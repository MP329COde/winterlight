import * as THREE from 'three';
import { adaptPerformance } from './performance.js';
import { FramePacer } from './frame-pacing.js';
import { FLAKES_PER_PARTICLE, createSnowBuffers, obstacleSignature, snowDomain, snowHeightField } from './snow.js';
import { createSnowMaterial, snowFieldTexture } from './snow-material.js';
import { updateEmberGlow } from './ember-glow.js';
import { FireSimulation } from './fire-simulation.js';
import { EmberSystem } from './embers.js';
import { createForestScene } from './forest-scene.js';
import { createChristmasTreeScene } from './christmas-tree-scene.js';
import { createWinterNightScene } from './winter-night-scene.js';
import { createFireplaceScene } from './fireplace-scene.js';
import { TextureLibrary } from './textures.js';
import { PostPipeline } from './post-processing.js';
import { exteriorEnvironment, interiorEnvironment, releasePmrem } from './sky.js';
import { referenceFor, sceneKind, createReferenceElements } from './reference-scenes.js';
import { firePulse } from './lighting.js';
import { BAKE_PRESETS, aspectMatches, bakeKey, bakeSize, photographicSettings, visualSettings } from './photo-bake.js';
import { bakeLoop } from './photo-baker.js';
import { PhotoPlayer } from './photo-player.js';
import { findCached, findShipped, storeBake } from './photo-store.js';

const shadowSizes = { low: 512, medium: 1024, high: 2048 };
const INTERIOR = new Set(['fireplace', 'cabin', 'tree']);

export class Engine {
  constructor(canvas, settings, onError, onStats = () => {}) {
    this.canvas = canvas;
    this.settings = settings;
    this.onError = onError;
    this.onStats = onStats;
    this.running = true;
    this.visible = !document.hidden;
    this.pacer = new FramePacer();
    this.time = 0;
    this.combustion = 1;
    this.frame = 0;
    this.timer = 0;
    this.sampleStart = 0;
    this.sampleFrames = 0;
    this.measuredFps = null;
    // Mode photographique : state = off | loading | baking | ready | error.
    this.photo = { state: 'off', key: null, progress: 0, source: null, player: null, token: 0, abort: null };
    // Le choix du GPU (intégré / dédié) n'est lu qu'à la création du contexte.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: settings.gpuPreference || 'default',
      stencil: false, preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x07090c);
    this.post = new PostPipeline(this.renderer);
    this.scene = new THREE.Scene();
    this.sceneId = settings.scene;
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
    this.cameraTarget = new THREE.Vector3(0, 2.1, 0);
    this.camera.position.set(6.6, 4.1, 9.5);
    this.camera.lookAt(this.cameraTarget);
    try {
      this.buildSelectedScene(settings);
      this.apply(settings);
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
      this.onVisibility = () => {
        this.visible = !document.hidden; this.pacer.reset(); this.sampleStart = 0; this.sampleFrames = 0;
        if (!this.visible) this.cancelScheduled();
        else if (this.running) this.schedule();
        else this.render();
      };
      document.addEventListener('visibilitychange', this.onVisibility);
      this.onContextLost = e => {
        e.preventDefault(); this.running = false; this.cancelScheduled();
        onError('Le contexte graphique a été perdu. Rechargez la page pour réessayer.');
      };
      canvas.addEventListener('webglcontextlost', this.onContextLost);
      this.resize();
      this.schedule();
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  // Les forêts extérieures dépendent du détail des arbres : leur changement reconstruit la scène.
  buildKey(settings) {
    const kind = sceneKind(settings);
    const trees = ['forest', 'night', 'cabin'].includes(kind) ? settings.treeQuality : '';
    return [settings.scene, settings.scene === 'photo' ? settings.photoIndex : '', settings.textureQuality, trees].join('|');
  }

  buildSelectedScene(settings) {
    this.textures = new TextureLibrary(settings.textureQuality, {
      onLoad: () => {
        this.renderer.shadowMap.needsUpdate = true;
        if (!this.running && this.visible) this.render();
      },
      onError: this.onError
    });
    this.builtKey = this.buildKey(settings);
    this.sceneKind = sceneKind(settings);
    const options = { textures: this.textures, quality: settings.treeQuality, settings,
      seed: settings.scene === 'photo' ? settings.photoIndex + 1 : 0 };
    if (this.sceneKind === 'forest') {
      this.forest = createForestScene(this.scene, options);
      this.moon = this.forest.moonlight;
    } else if (this.sceneKind === 'night') {
      this.forest = createWinterNightScene(this.scene, options);
      this.moon = this.forest.moonlight;
    } else if (this.sceneKind === 'tree') {
      this.treeScene = createChristmasTreeScene(this.scene, settings.treeQuality, options);
      this.moon = this.treeScene.keyLight;
    } else {
      const cabin = this.sceneKind === 'cabin';
      this.fireplace = createFireplaceScene(this.scene, { ...options, cabin });
      Object.assign(this, {
        fire: this.fireplace.fire, fireMaterial: this.fireplace.fireMaterial, fireLight: this.fireplace.fireLight,
        burningLogs: this.fireplace.burningLogs, emberMaterial: this.fireplace.emberMaterial,
        roomDetails: this.fireplace.roomDetails, cabin: this.fireplace.cabin, moon: this.fireplace.moon
      });
    }
    const recipe = referenceFor(settings);
    if (recipe) this.reference = createReferenceElements(this.scene, this.textures, recipe, {
      quality: settings.treeQuality, fireplace: this.fireplace
    });
    this.createSnow();
  }

  updateEnvironment(settings) {
    const exterior = !INTERIOR.has(this.sceneKind);
    const key = exterior ? `sky:${settings.skyMood}` : this.sceneKind === 'cabin' ? 'interior:closed' : 'interior:window';
    // L'IBL ne dépend que de l'ambiance : il survit aux reconstructions de scène (profil, qualité…).
    // Le recalculer recompile ses shaders, ce qui coûte des dizaines de secondes sur SwiftShader.
    if (this.envMood !== key) {
      this.envTarget?.dispose();
      this.envTarget = exterior ? exteriorEnvironment(this.renderer, settings.skyMood)
        : interiorEnvironment(this.renderer, { window: this.sceneKind !== 'cabin' });
      this.envMood = key;
    }
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = settings.envIntensity * (exterior ? .6 : .35);
  }

  // Neige animée sur le GPU : seules des graines fixes sont envoyées, à la création ou quand
  // le nombre de flocons change ; l'animation ne met à jour que quelques uniformes.
  createSnow() {
    this.snowPositions = new Float32Array();
    this.snowSpeeds = new Float32Array();
    this.snowSizes = new Float32Array();
    this.snowPhases = new Float32Array();
    this.snowGeometry = this.snowGeometryFor();
    this.snowState = { fall: 0, drift: 0 };
    this.snowFieldKey = null;
    this.snow = new THREE.Points(this.snowGeometry, createSnowMaterial());
    this.snow.name = 'falling-snow';
    this.snow.frustumCulled = false;
    this.scene.add(this.snow);
  }
  snowGeometryFor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    geometry.setAttribute('flakeSize', new THREE.BufferAttribute(this.snowSizes, 1));
    geometry.setAttribute('phase', new THREE.BufferAttribute(this.snowPhases, 1));
    geometry.setAttribute('speed', new THREE.BufferAttribute(this.snowSpeeds, 1));
    return geometry;
  }
  // Volume de chute et carte des hauteurs (sol, sapins, toits), recalculée si les obstacles changent.
  updateSnowField() {
    const uniforms = this.snow.material.uniforms;
    const domain = snowDomain(this.sceneKind);
    uniforms.domain.value.set(domain.minX, domain.maxX - domain.minX, domain.minZ, domain.maxZ - domain.minZ);
    uniforms.heights.value.set(domain.top, domain.bottom);
    const outdoors = this.sceneKind === 'forest' || this.sceneKind === 'night';
    const useField = this.fallingSnowEnabled() && (outdoors || this.snowObstacles.length > 0);
    uniforms.useField.value = useField ? 1 : 0;
    if (!useField) return;
    const key = obstacleSignature(this.sceneKind, this.snowObstacles);
    if (key === this.snowFieldKey) return;
    this.snowFieldKey = key;
    this.snowField = snowHeightField(this.sceneKind, this.snowObstacles);
    const previous = uniforms.field.value;
    uniforms.field.value = snowFieldTexture(this.snowField);
    previous.dispose();
  }
  // Densité affichée (adaptation de qualité) sans réallouer les tampons.
  setSnowDensity(particles) {
    this.snowGeometry.setDrawRange(0, Math.min(this.snowSpeeds.length, particles * FLAKES_PER_PARTICLE));
  }
  apply(requested) {
    const photographic = requested.renderMode === 'photographic';
    const settings = photographic ? photographicSettings(requested) : requested;
    this.requested = requested;
    const resetAdaptive = !this.settings || ['scene', 'photoIndex', 'scale', 'particles', 'fps', 'automatic'].some(key => settings[key] !== this.settings[key]);
    if (settings.scene !== this.sceneId || this.buildKey(settings) !== this.builtKey) {
      this.retainPrograms();
      this.disposeScene();
      this.scene = new THREE.Scene();
      this.sceneId = settings.scene;
      this.buildSelectedScene(settings);
    }
    this.settings = settings;
    if (resetAdaptive || !this.adaptive) {
      this.adaptive = { scale: settings.scale, particles: settings.particles, slowSamples: 0, fastSamples: 0 };
      this.sampleStart = 0; this.sampleFrames = 0;
      this.measuredFps = null;
    }
    this.renderer.shadowMap.enabled = settings.shadows;
    this.applyShadows(settings);
    this.updateEnvironment(settings);
    const angle = THREE.MathUtils.degToRad(settings.cameraAngle);
    if (this.fireplace) {
      this.applyFireplace(settings);
      const cabin = this.sceneKind === 'cabin';
      if (cabin) this.cabin.applySettings(settings);
      (this.cabin || this.fireplace.view)?.setTreesVisible(settings.landscapeTrees);
      const a = (cabin ? 0 : Math.atan2(6.6, 9.5)) + angle;
      const radius = cabin ? 10.5 : 9.5;
      this.setCamera(Math.sin(a) * radius, 3.6, -2.1 + Math.cos(a) * radius, 0, 1.9, -2.1);
    } else if (this.forest) {
      this.forest.setTreesVisible(settings.landscapeTrees);
      this.forest.applySettings(settings);
      this.forest.aurora.visible = settings.aurora;
      this.forest.stars.visible = settings.stars && settings.skyMood === 'night';
      if (this.forest.clouds) this.forest.clouds.visible = settings.clouds;
      this.forest.fog.density = settings.fogDensity;
      this.scene.fog = settings.fog ? this.forest.fog : null;
      this.forest.animateTrees(this.time, settings.treeMotion ? settings.wind : 0);
      this.setCamera(Math.sin(angle)*8, 2.6, Math.cos(angle)*8, 0, 2.9, -8);
    } else if (this.treeScene) {
      this.treeScene.applyDecor(settings);
      this.treeScene.decorated.apply(settings);
      this.treeScene.view?.setTreesVisible(settings.landscapeTrees);
      this.treeScene.gifts.visible = settings.treeGifts;
      this.treeScene.animate(this.time, settings.lightAnimation, 1);
      this.setCamera(Math.sin(angle)*7.2, 2.6, Math.cos(angle)*7.2 + .3, 0, 1.9, 0);
    }
    const recipe = referenceFor(settings);
    if (recipe) {
      const [x, y, z, tx, ty, tz] = recipe.camera;
      const dx = x - tx, dz = z - tz;
      this.setCamera(tx + dx * Math.cos(angle) + dz * Math.sin(angle), y,
        tz + dz * Math.cos(angle) - dx * Math.sin(angle), tx, ty, tz);
      this.reference.apply(settings);
      this.reference.animate(this.time, settings);
    }
    this.post.apply(this.scene, this.camera, settings);
    this.post.setFocus(this.camera.position.distanceTo(this.cameraTarget));
    // Ombres statiques : la géométrie ne bouge pas (hors sapins au vent), les cartes
    // d'ombre ne sont recalculées qu'après un changement de réglage.
    this.renderer.shadowMap.autoUpdate = !!this.forest && settings.landscapeTrees && settings.treeMotion && settings.wind !== 0;
    this.renderer.shadowMap.needsUpdate = true;
    this.snow.material.uniforms.sizeScale.value = settings.snowSize;
    this.snow.material.uniforms.flakeStyle.value = { flakes: 0, powder: 1, crystals: 2 }[settings.flakeModel];
    const source = this.cabin?.outside || this.moon;
    const snowUniforms = this.snow.material.uniforms;
    if (source) snowUniforms.snowLight.value.copy(source.color).multiplyScalar(.25 + Math.min(source.intensity, 2) * .28);
    snowUniforms.fogDensity.value = this.scene.fog?.density ?? 0;
    if (this.scene.fog) snowUniforms.fogColor.value.copy(this.scene.fog.color);
    this.snow.visible = this.fallingSnowEnabled();
    this.resizeSnow(this.fallingSnowEnabled() ? settings.particles * FLAKES_PER_PARTICLE : 0);
    this.setSnowDensity(this.adaptive.particles);
    this.snowObstacles = [...(this.forest?.snowObstacles ?? []), ...(this.reference?.snowObstacles ?? [])];
    this.updateSnowField();
    this.updateSnowMotion(0);
    this.snow.material.uniforms.focusDistance.value = Math.max(1, this.camera.position.distanceTo(this.cameraTarget));
    this.resize(true);
    this.updatePhotographic(requested);
    this.reportStats();
    this.schedule();
  }
  setCamera(x, y, z, tx, ty, tz) {
    this.camera.position.set(x, y, z);
    this.cameraTarget.set(tx, ty, tz);
    this.camera.lookAt(this.cameraTarget);
  }
  applyShadows(settings) {
    const size = shadowSizes[settings.shadowQuality];
    this.scene.traverse(object => {
      if (!object.isLight || !object.shadow) return;
      const target = object.isPointLight ? size / 2 : size;
      if (object.shadow.mapSize.x !== target) {
        object.shadow.mapSize.set(target, target);
        object.shadow.map?.dispose(); object.shadow.map = null;
      }
      if (!settings.shadows && object.shadow.map) { object.shadow.map.dispose(); object.shadow.map = null; }
    });
  }
  applyFireplace(settings) {
    this.fireplace.settings = settings;
    this.fireplace.applyDecor(settings);
    const lit = settings.hearthModel !== 'none' && settings.fire && referenceFor(settings)?.hearth !== false;
    this.fire.visible = lit;
    if (lit) {
      if (!this.fireSimulation) this.fireSimulation = new FireSimulation(this.renderer, settings.fireQuality);
      else this.fireSimulation.setQuality(settings.fireQuality);
      this.fireMaterial.uniforms.fluid.value = this.fireSimulation.texture;
    } else if (this.fireSimulation) {
      this.fireSimulation.dispose();
      this.fireSimulation = null;
      this.fireMaterial.uniforms.fluid.value = null;
    }
    if (lit && settings.embers) {
      if (!this.embers || this.embers.quality !== settings.fireQuality) {
        this.embers?.dispose();
        this.embers = new EmberSystem(settings.fireQuality);
        this.scene.add(this.embers.points);
      }
    } else if (this.embers) {
      this.embers.dispose();
      this.embers = null;
    }
    const uniforms = this.fireMaterial.uniforms;
    // Départ des rayons tramé par pixel : 32 pas suffisent sans bandes visibles.
    uniforms.steps.value = { low: 12, medium: 20, high: 32 }[settings.fireQuality];
    uniforms.smokeEnabled.value = settings.smoke ? 1 : 0;
    uniforms.strength.value = settings.fireStrength * this.combustion;
    uniforms.wind.value = settings.wind;
    uniforms.temperature.value = settings.fireColor;
    const shape = uniforms.flameShape.value;
    if (settings.flameModel === 'low') shape.set(.52, 1.18, .66);
    else if (settings.flameModel === 'lively') shape.set(1.14, .72, 1.45);
    else shape.set(1,1,1);
    // La couleur de la lumière suit la température de la flamme.
    this.fireLight.color.setRGB(1, .42 + .14 * settings.fireColor, .14 + .16 * Math.max(0, settings.fireColor) );
    this.fireLight.visible = lit;
    this.fireLight.castShadow = lit && settings.shadows;
    this.fireplace.tree.apply(settings);
    this.fireplace.gifts.visible = settings.treeGifts;
    this.fireplace.animateDecorations(this.time, settings.lightAnimation, settings.lights ? 1 : 0);
    this.updateFireLighting();
  }
  updateFireLighting() {
    const s = this.settings, on = this.fire.visible ? 1 : 0;
    this.fireLight.intensity = on * this.fireIntensity() * s.fireStrength;
    this.emberMaterial.emissiveIntensity = on * s.fireStrength * this.combustion * 1.6;
    this.burningLogs.glow.emissiveIntensity = on * s.fireStrength * this.combustion * 4;
  }
  resize(force = false) {
    if (this.baking) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    // Plafond de pixels : borne la mémoire des cibles HDR du post-traitement
    // (un écran 5K à 150 % dépasserait sinon plusieurs centaines de Mio).
    const wanted = Math.min(window.devicePixelRatio || 1, 2) * this.adaptive.scale;
    const budget = (this.settings.maxPixels || 8.3) * 1e6;
    const ratio = Math.max(.1, Math.min(wanted, Math.sqrt(budget / (w * h))));
    if (force || w !== this.renderWidth || h !== this.renderHeight || ratio !== this.renderRatio) {
      this.renderWidth = w; this.renderHeight = h; this.renderRatio = ratio;
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w,h,false);
      this.post.setSize(w, h, ratio);
      this.camera.aspect = w/h; this.camera.updateProjectionMatrix();
    }
    this.snow.material.uniforms.viewportHeight.value = this.canvas.height;
    this.snow.material.uniforms.pixelRatio.value = ratio;
    // Caméra fixe : un léger recadrage est accepté, un changement net de proportion demande un nouveau précalcul.
    const manifest = this.photo.player?.manifest;
    if (manifest && !aspectMatches(manifest, w, h, .15)) { this.photo.key = null; this.updatePhotographic(this.requested); }
    if (!this.running && this.visible) this.render();
  }
  render() {
    if (this.photo.state === 'ready' && this.renderer.getRenderTarget() === null) {
      this.photo.player.render(this.renderer, this.time, this.canvas.width, this.canvas.height);
      return;
    }
    this.renderFrame();
  }
  // Rendu de la scène 3D elle-même (temps réel ou sous-image d'un précalcul).
  renderFrame() {
    if (this.fire) {
      this.fire.updateWorldMatrix(true, false);
      this.fireMaterial.uniforms.localCamera.value.copy(this.camera.position);
      this.fire.worldToLocal(this.fireMaterial.uniforms.localCamera.value);
    }
    // Un rendu vers une cible explicite (tests, captures) contourne le post-traitement.
    if (this.renderer.getRenderTarget() !== null || !this.post.composer) this.renderer.render(this.scene, this.camera);
    else this.post.render(this.time);
    this.releaseRetained();
  }
  resizeSnow(count) {
    if (count === this.snowSpeeds.length) return;
    const buffers = createSnowBuffers(count, this.snowPositions, this.snowSpeeds, this.sceneKind, this.snowSizes, this.snowPhases);
    this.snowPositions = buffers.positions;
    this.snowSpeeds = buffers.speeds;
    this.snowSizes = buffers.sizes;
    this.snowPhases = buffers.phases;
    const geometry = this.snowGeometryFor();
    const oldGeometry = this.snowGeometry;
    this.snowGeometry = geometry;
    this.snow.geometry = geometry;
    oldGeometry.dispose();
  }
  fireIntensity() { return 16 * this.combustion; }
  fallingSnowEnabled() { return this.sceneKind !== 'tree' && this.settings.snow; }
  reportStats() {
    const snowBytes = this.snowPositions.byteLength + this.snowSpeeds.byteLength +
      this.snowSizes.byteLength + this.snowPhases.byteLength;
    const firePixelBytes = this.fireSimulation?.targets.reduce((sum, target) => sum + target.width*target.height*4*this.fireSimulation.bytesPerChannel, 0) || 0;
    this.onStats({
      fps: this.measuredFps, scale: this.adaptive.scale,
      particles: this.fallingSnowEnabled() ? this.adaptive.particles : 0, snowBytes, firePixelBytes,
      treeBytes: (this.treeScene?.branchMatrixBytes ?? 0) + (this.fireplace?.tree.branchMatrixBytes ?? 0) +
        (this.reference?.branchMatrixBytes ?? 0), passes: this.post.passCount,
      photo: { state: this.photo.state, progress: this.photo.progress, source: this.photo.source,
        width: this.photo.player?.manifest.width ?? null, height: this.photo.player?.manifest.height ?? null,
        error: this.photo.error ?? null }
    });
  }
  // Toujours rAF : un setTimeout avant rAF décale l'image d'une synchronisation au hasard
  // (saccades). Le plafond d'i/s est appliqué par le cadenceur, sur la synchronisation.
  schedule() {
    if (!this.running || !this.visible || this.frame) return;
    this.frame = requestAnimationFrame(this.onFrame ??= t => this.tick(t));
  }
  cancelScheduled() {
    if (this.frame) cancelAnimationFrame(this.frame);
    if (this.timer) clearTimeout(this.timer);
    this.frame = 0; this.timer = 0;
  }
  tick(now) {
    this.frame = 0;
    if (!this.running || !this.visible) return;
    const dt = this.pacer.frame(now, this.settings.fps);
    if (dt > 0) {
      // Pendant un précalcul, c'est le précalcul qui fait avancer le temps et rend les images.
      if (this.photo.state === 'baking') { this.schedule(); return; }
      if (this.photo.state === 'ready') this.time += dt;
      else this.advance(dt);
      this.render();
      if (!this.sampleStart) this.sampleStart = now;
      this.sampleFrames++;
      if (now - this.sampleStart >= 5000) {
        const fps = this.sampleFrames * 1000 / (now - this.sampleStart);
        if (this.settings.automatic) {
          this.adaptive = adaptPerformance(this.adaptive, fps, this.pacer.targetFps(this.settings.fps), { ...this.settings, snow: this.fallingSnowEnabled() });
          this.setSnowDensity(this.adaptive.particles);
          this.resize();
        }
        this.measuredFps = fps;
        this.reportStats();
        this.sampleStart = now; this.sampleFrames = 0;
      }
    }
    this.schedule();
  }
  // Une étape de simulation : feu, fumée, braises, lumières, vent, ciel et neige.
  advance(dt) {
    this.time += dt;
    if (this.fireplace) {
      this.animateFireplace(dt);
      if (this.cabin) this.cabin.sky.material.uniforms.time.value = this.time;
    } else if (this.forest) {
      this.forest.auroraMaterial.uniforms.time.value = this.time;
      this.forest.starMaterial.uniforms.time.value = this.time;
      this.forest.sky.material.uniforms.time.value = this.time;
      if (this.forest.clouds?.visible) this.forest.cloudMaterial.uniforms.time.value = this.time;
      this.forest.animateTrees(this.time, this.settings.treeMotion ? this.settings.wind : 0);
    } else if (this.treeScene && this.settings.lights) {
      this.treeScene.animate(this.time, this.settings.lightAnimation, 1);
    }
    this.reference?.animate(this.time, this.settings);
    if (this.fallingSnowEnabled()) this.updateSnowMotion(dt);
  }
  // Accumulateurs de la loi de chute (voir snowPosition) : aucun tampon n'est renvoyé.
  updateSnowMotion(dt) {
    const uniforms = this.snow.material.uniforms, settings = this.settings;
    this.snowState.fall += dt * settings.snowSpeed;
    this.snowState.drift += dt * settings.wind * .3;
    // Les accumulateurs sont repliés sur une période commune pour garder la précision float32.
    if (this.snowState.fall > 1e4) this.snowState.fall %= 1e4;
    if (Math.abs(this.snowState.drift) > 1e4) this.snowState.drift %= 1e4;
    uniforms.fall.value = this.snowState.fall;
    uniforms.drift.value = this.snowState.drift;
    uniforms.time.value = this.time % 3600;
    uniforms.fallRate.value = settings.snowSpeed;
    uniforms.driftRate.value = settings.wind * .3;
    // Obturateur à 180° en temps réel ; le précalcul fait son propre flou de bougé.
    uniforms.shutter.value = this.baking ? 0 : Math.min(dt, 1 / 20) * .5;
  }
  animateFireplace(dt) {
    this.combustion = firePulse(this.time);
    this.fireMaterial.uniforms.time.value = this.time;
    this.fireMaterial.uniforms.strength.value = this.settings.fireStrength * this.combustion;
    if (this.fireSimulation) {
      this.fireSimulation.step(dt, this.time, this.settings.fireStrength * this.combustion, this.settings.wind);
      this.fireMaterial.uniforms.fluid.value = this.fireSimulation.texture;
    }
    this.embers?.update(dt, this.settings.fireStrength * this.combustion, this.settings.wind);
    this.updateFireLighting();
    updateEmberGlow(this.emberMaterial, this.time);
    updateEmberGlow(this.burningLogs?.glow, this.time);
    if (this.settings.lights) this.fireplace.animateDecorations(this.time, this.settings.lightAnimation, 1);
    if (this.settings.candles) {
      this.roomDetails.candleFlames.forEach((flame, i) => {
        const flicker = .9 + .06*Math.sin(this.time*(7.3+i*1.37)+i*2) + .04*Math.sin(this.time*(17.1+i*2.3));
        flame.scale.set(.92+.08*flicker, flicker, .92+.08*flicker);
        flame.rotation.z = .04*Math.sin(this.time*(2.1+i*.4)) + this.settings.wind*.08;
        this.roomDetails.candleLights[i].intensity = .55*flicker;
      });
    }
  }
  setRunning(value) {
    const wasRunning = this.running;
    this.running = value; this.pacer.reset(); this.sampleStart = 0; this.sampleFrames = 0;
    if (!value) {
      this.cancelScheduled();
      if (wasRunning && this.visible) this.render();
    }
    this.schedule();
  }
  stop() { this.setRunning(false); }
  disposeScene() {
    this.cabin?.dispose(); this.cabin = null;
    this.forest?.dispose?.();
    this.fireplace?.dispose?.();
    this.treeScene?.dispose?.();
    this.reference?.dispose(); this.reference = null;
    this.embers?.dispose(); this.embers = null;
    this.retire(this.fireSimulation); this.fireSimulation = null;
    this.retire(this.snow?.material.uniforms.field.value);
    const geometries = new Set(), materials = new Set();
    this.scene.traverse(obj => {
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material) (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(m => materials.add(m));
      if (obj.isInstancedMesh) obj.dispose();
      if (obj.isLight && obj.shadow) obj.shadow.dispose();
    });
    geometries.forEach(g => g.dispose()); materials.forEach(m => this.retire(m));
    this.textures?.dispose(); this.textures = null;
    this.scene.environment = null;
    this.scene.clear();
    this.fire = null; this.fireMaterial = null; this.forest = null; this.treeScene = null; this.moon = null; this.fireplace = null;
    this.roomDetails = null;
    this.fireLight = null; this.emberMaterial = null; this.burningLogs = null;
    this.snow = null; this.snowGeometry = null;
    this.snowPositions = null; this.snowSpeeds = null; this.snowSizes = null; this.snowPhases = null;
    this.snowObstacles = null;
    this.snowField = null; this.snowFieldKey = null; this.snowState = null;
  }
  // Une reconstruction (changement de profil, de qualité…) garde les programmes et les matériaux de
  // l'ancienne scène jusqu'au premier rendu de la nouvelle : three réutilise alors les programmes
  // dont la clé est inchangée au lieu de les recompiler (≈ 20 s par reconstruction sous SwiftShader).
  // Les ShaderMaterial doivent rester vivants : la clé de leur programme dépend du cache de leur code.
  retainPrograms() {
    this.retained ??= { programs: new Set(), resources: [] };
    for (const program of this.renderer.info.programs ?? []) {
      if (this.retained.programs.has(program)) continue;
      program.usedTimes++;
      this.retained.programs.add(program);
    }
  }
  retire(resource) {
    if (!resource) return;
    if (this.retained) this.retained.resources.push(resource);
    else resource.dispose();
  }
  releaseRetained() {
    const retained = this.retained;
    if (!retained) return;
    this.retained = null;
    retained.resources.forEach(resource => resource.dispose());
    // Même libération que WebGLPrograms.releaseProgram (three r180), qui n'est pas exposé.
    const programs = this.renderer.info.programs;
    for (const program of retained.programs) {
      if (--program.usedTimes > 0) continue;
      const index = programs.indexOf(program);
      if (index >= 0) { programs[index] = programs[programs.length - 1]; programs.pop(); }
      program.destroy();
    }
  }
  // Définition du précalcul : celle de l'écran, plafonnée par le préréglage.
  photoSize(preset) {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, this.canvas.clientWidth || 1280) * ratio, height = Math.max(1, this.canvas.clientHeight || 720) * ratio;
    return bakeSize(width, height, BAKE_PRESETS[preset].megapixels);
  }
  updatePhotographic(settings) {
    if (settings.renderMode !== 'photographic') { this.stopPhoto(); return; }
    const preset = BAKE_PRESETS[settings.bakeQuality] ? settings.bakeQuality : 'standard';
    const key = bakeKey(settings, preset);
    if (this.photo.key === key && this.photo.state !== 'error') return;
    this.stopPhoto();
    const token = ++this.photo.token;
    Object.assign(this.photo, { state: 'loading', key, progress: 0, source: null, error: null });
    this.loadPhotographic(token, key, preset, this.photoSize(preset), settings).catch(error => {
      if (token !== this.photo.token || error?.name === 'AbortError') return;
      Object.assign(this.photo, { state: 'error', error: String(error?.message || error) });
      this.reportStats();
      if (!this.running && this.visible) this.render();
    });
  }
  // Cherche le précalcul (cache local, puis CI) ; à défaut, le calcule dans l'application.
  async loadPhotographic(token, key, preset, size, settings) {
    const current = () => token === this.photo.token && !this.disposed;
    let source = await findCached(key, size.width, size.height);
    if (!source && current()) source = await findShipped(key, size.width, size.height);
    if (!current()) return;
    if (!source) {
      const controller = new AbortController();
      Object.assign(this.photo, { state: 'baking', abort: controller, source: 'bake' });
      let reported = 0;
      const { manifest, blobs } = await bakeLoop(this, preset, {
        key, width: size.width, height: size.height, settings: visualSettings(settings), signal: controller.signal,
        onProgress: progress => {
          this.photo.progress = progress;
          if (progress === 1 || performance.now() - reported > 500) { reported = performance.now(); this.reportStats(); }
        }
      });
      this.photo.abort = null;
      if (!current()) return;
      storeBake(manifest, blobs);
      source = { manifest, source: 'bake', frame: async index => blobs[index] };
    }
    const player = new PhotoPlayer(source);
    try { await player.ready(); }
    catch (error) { player.dispose(); throw error; }
    if (!current()) { player.dispose(); return; }
    Object.assign(this.photo, { state: 'ready', player, source: source.source, progress: 1 });
    this.time = 0;
    this.reportStats();
    this.render();
    this.schedule();
  }
  stopPhoto() {
    this.photo.token++;
    this.photo.abort?.abort();
    this.photo.player?.dispose();
    Object.assign(this.photo, { state: 'off', key: null, progress: 0, source: null, player: null, abort: null, error: null });
  }
  // Le précalcul rend à sa propre définition, sans toucher à la taille affichée du canevas.
  beginBake(width, height) {
    this.baking = true;
    this.bakeId = (this.bakeId || 0) + 1;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.post.setSize(width, height, 1);
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
    this.snow.material.uniforms.viewportHeight.value = height;
    this.renderer.shadowMap.needsUpdate = true;
    return this.bakeId;
  }
  // Un précalcul annulé ne doit pas rétablir la taille pendant qu'un autre a commencé.
  endBake(id) {
    if (id !== this.bakeId) return;
    this.baking = false;
    if (!this.disposed) this.resize(true);
  }
  dispose() {
    this.disposed = true;
    this.stopPhoto();
    this.running = false; this.cancelScheduled(); this.resizeObserver?.disconnect();
    if (this.onVisibility) document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.onContextLost) this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.disposeScene(); this.releaseRetained(); this.envTarget?.dispose(); this.envTarget = null; this.envMood = null;
    this.post.dispose(); releasePmrem(this.renderer); this.renderer.dispose();
  }
}
