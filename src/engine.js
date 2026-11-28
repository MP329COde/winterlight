import * as THREE from 'three';
import { adaptPerformance } from './performance.js';
import { advanceSnow, createSnowBuffers } from './snow.js';
import { FireSimulation } from './fire-simulation.js';
import { EmberSystem } from './embers.js';
import { createForestScene } from './forest-scene.js';
import { createChristmasTreeScene } from './christmas-tree-scene.js';
import { createWinterNightScene } from './winter-night-scene.js';
import { createFireplaceScene } from './fireplace-scene.js';
import { TextureLibrary } from './textures.js';
import { PostPipeline } from './post-processing.js';
import { exteriorEnvironment, interiorEnvironment, releasePmrem } from './sky.js';

const photoUrls = Object.entries(import.meta.glob('../fond_image/*.jpeg', { eager: true, query: '?url', import: 'default' }))
  .sort(([a], [b]) => a.localeCompare(b)).map(([, url]) => url);

// Flocons : disque doux ; les flocons proches sont plus grands, plus flous et plus
// transparents (hors de la profondeur de champ), les lointains plus nets et ténus.
const snowVertex = `
  attribute float flakeSize;
  uniform float viewportHeight;
  uniform float sizeScale;
  varying float vBlur;
  varying float vFade;
  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewPosition;
    float depth = max(.1, -viewPosition.z);
    gl_PointSize = clamp(flakeSize * sizeScale * viewportHeight * .5 / depth, 1.0, 48.0);
    vBlur = smoothstep(6.0, 1.5, depth);
    vFade = smoothstep(.0, 1.0, depth) * mix(1.0, .45, vBlur);
  }
`;
const snowFragment = `
  varying float vBlur;
  varying float vFade;
  uniform int flakeStyle;
  void main() {
    float d = length(gl_PointCoord - .5);
    float alpha = 1.0 - smoothstep(mix(.16, .02, vBlur), .5, d);
    if (flakeStyle == 1) alpha *= 1.0-smoothstep(.04,.31,d);
    if (flakeStyle == 2) {
      vec2 p = gl_PointCoord-.5;
      float veins = pow(abs(cos(3.0*atan(p.y,p.x))),5.0);
      alpha *= 1.0-smoothstep(.08+.27*veins,.18+.31*veins,d);
    }
    if (alpha < .01) discard;
    gl_FragColor = vec4(vec3(.9, .94, 1.0) * 1.15, alpha * .9 * vFade);
  }
`;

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
    this.last = 0;
    this.lastRendered = 0;
    this.time = 0;
    this.combustion = 1;
    this.combustionTarget = 1;
    this.combustionTimer = 0;
    this.frame = 0;
    this.timer = 0;
    this.sampleStart = 0;
    this.sampleFrames = 0;
    this.measuredFps = null;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'default' });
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
        this.visible = !document.hidden; this.last = 0; this.lastRendered = 0; this.sampleStart = 0; this.sampleFrames = 0;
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
    const trees = settings.scene === 'forest' || settings.scene === 'night' || settings.scene === 'cabin' ? settings.treeQuality : '';
    return [settings.scene, settings.textureQuality, trees].join('|');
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
    const options = { textures: this.textures, quality: settings.treeQuality, settings };
    if (this.sceneId === 'forest') {
      this.forest = createForestScene(this.scene, options);
      this.moon = this.forest.moonlight;
    } else if (this.sceneId === 'night') {
      this.forest = createWinterNightScene(this.scene, options);
      this.moon = this.forest.moonlight;
    } else if (this.sceneId === 'tree') {
      this.treeScene = createChristmasTreeScene(this.scene, settings.treeQuality, options);
      this.moon = this.treeScene.keyLight;
    } else if (this.sceneId !== 'photo') {
      const cabin = this.sceneId === 'cabin';
      this.fireplace = createFireplaceScene(this.scene, { ...options, cabin });
      Object.assign(this, {
        fire: this.fireplace.fire, fireMaterial: this.fireplace.fireMaterial, fireLight: this.fireplace.fireLight,
        burningLogs: this.fireplace.burningLogs, emberMaterial: this.fireplace.emberMaterial,
        roomDetails: this.fireplace.roomDetails, cabin: this.fireplace.cabin, moon: this.fireplace.moon
      });
    }
    this.envMood = null;
    this.createSnow();
  }

  updateEnvironment(settings) {
    if (this.sceneId === 'photo') return;
    const exterior = !INTERIOR.has(this.sceneId);
    const key = exterior ? settings.skyMood : 'interior';
    if (this.envMood !== key) {
      this.envTarget?.dispose();
      this.envTarget = exterior ? exteriorEnvironment(this.renderer, settings.skyMood)
        : interiorEnvironment(this.renderer, { window: this.sceneId !== 'cabin' });
      this.scene.environment = this.envTarget.texture;
      this.envMood = key;
    }
    this.scene.environmentIntensity = settings.envIntensity * (exterior ? .6 : .35);
  }

  createSnow() {
    this.snowGeometry = new THREE.BufferGeometry();
    this.snowPositions = new Float32Array();
    this.snowSpeeds = new Float32Array();
    this.snowSizes = new Float32Array();
    this.snowPhases = new Float32Array();
    this.snowGeometry.setAttribute('position', new THREE.BufferAttribute(this.snowPositions,3));
    this.snowGeometry.setAttribute('flakeSize', new THREE.BufferAttribute(this.snowSizes,1));
    this.snow = new THREE.Points(this.snowGeometry, new THREE.ShaderMaterial({
      uniforms: { viewportHeight: { value: 1 }, sizeScale: { value: 1 }, flakeStyle: { value: 0 } }, vertexShader: snowVertex, fragmentShader: snowFragment,
      transparent:true, depthWrite:false
    }));
    this.snow.frustumCulled = false;
    this.scene.add(this.snow);
  }
  apply(settings) {
    const resetAdaptive = !this.settings || ['scene', 'scale', 'particles', 'fps', 'automatic'].some(key => settings[key] !== this.settings[key]);
    if (settings.scene !== this.sceneId || this.buildKey(settings) !== this.builtKey) {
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
      const cabin = this.sceneId === 'cabin';
      if (cabin) this.cabin.applySettings(settings);
      (this.cabin || this.fireplace.view)?.setTreesVisible(settings.landscapeTrees);
      const a = (cabin ? 0 : Math.atan2(6.6, 9.5)) + angle;
      const radius = cabin ? 10.5 : 9.5;
      this.setCamera(Math.sin(a) * radius, 3.6, -2.1 + Math.cos(a) * radius, 0, 1.9, -2.1);
    } else if (this.forest) {
      this.forest.setTreesVisible(settings.landscapeTrees);
      this.forest.applySettings(settings);
      this.forest.aurora.visible = settings.aurora;
      this.forest.stars.visible = settings.stars;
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
    } else if (this.sceneId === 'photo') {
      this.loadPhoto(settings.photoIndex);
    }
    this.post.apply(this.scene, this.camera, settings);
    // Les photographies sont déjà développées : pas de mappage tonal, seulement l'exposition.
    if (this.sceneId === 'photo') this.renderer.toneMapping = THREE.LinearToneMapping;
    this.post.setFocus(this.camera.position.distanceTo(this.cameraTarget));
    // Ombres statiques : la géométrie ne bouge pas (hors sapins au vent), les cartes
    // d'ombre ne sont recalculées qu'après un changement de réglage.
    this.renderer.shadowMap.autoUpdate = !!this.forest && settings.landscapeTrees && settings.treeMotion && settings.wind !== 0;
    this.renderer.shadowMap.needsUpdate = true;
    this.snow.material.uniforms.sizeScale.value = settings.snowSize;
    this.snow.material.uniforms.flakeStyle.value = { flakes: 0, powder: 1, crystals: 2 }[settings.flakeModel];
    this.snow.visible = this.fallingSnowEnabled();
    this.resizeSnow(this.fallingSnowEnabled() ? this.adaptive.particles : 0);
    this.resize(true);
    this.reportStats();
    if (this.sceneId === 'photo') this.cancelScheduled();
    else this.schedule();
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
    const lit = settings.hearthModel !== 'none' && settings.fire;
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
    uniforms.steps.value = { low: 12, medium: 24, high: 48 }[settings.fireQuality];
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
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2) * this.adaptive.scale;
    if (force || w !== this.renderWidth || h !== this.renderHeight || ratio !== this.renderRatio) {
      this.renderWidth = w; this.renderHeight = h; this.renderRatio = ratio;
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w,h,false);
      this.post.setSize(w, h, ratio);
      this.camera.aspect = w/h; this.camera.updateProjectionMatrix();
    }
    this.snow.material.uniforms.viewportHeight.value = this.canvas.height;
    if ((!this.running || this.sceneId === 'photo') && this.visible) this.render();
  }
  render() {
    if (this.fire) {
      this.fire.updateWorldMatrix(true, false);
      this.fireMaterial.uniforms.localCamera.value.copy(this.camera.position);
      this.fire.worldToLocal(this.fireMaterial.uniforms.localCamera.value);
    }
    // Un rendu vers une cible explicite (tests, captures) contourne le post-traitement.
    if (this.renderer.getRenderTarget() !== null || !this.post.composer) this.renderer.render(this.scene, this.camera);
    else this.post.render(this.time);
  }
  resizeSnow(count) {
    if (count === this.snowSpeeds.length) return;
    const buffers = createSnowBuffers(count, this.snowPositions, this.snowSpeeds, this.sceneId, this.snowSizes, this.snowPhases);
    this.snowPositions = buffers.positions;
    this.snowSpeeds = buffers.speeds;
    this.snowSizes = buffers.sizes;
    this.snowPhases = buffers.phases;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    geometry.setAttribute('flakeSize', new THREE.BufferAttribute(this.snowSizes, 1));
    const oldGeometry = this.snowGeometry;
    this.snowGeometry = geometry;
    this.snow.geometry = geometry;
    oldGeometry.dispose();
  }
  fireIntensity() { return 16 * this.combustion; }
  fallingSnowEnabled() { return this.sceneId !== 'tree' && this.sceneId !== 'photo' && this.settings.snow; }
  loadPhoto(index) {
    if (this.photoIndex === index) return;
    this.photoIndex = index;
    const token = this.photoToken = Symbol();
    new THREE.TextureLoader().load(photoUrls[index], texture => {
      if (this.photoToken !== token) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace;
      this.photoTexture?.dispose();
      this.photoTexture = texture;
      this.scene.background = texture;
      if (this.visible) this.render();
    }, undefined, () => {
      if (this.photoToken === token) {
        this.photoIndex = null;
        this.onError('Impossible de charger cette image de fond.');
      }
    });
  }
  reportStats() {
    const snowBytes = this.snowPositions.byteLength + this.snowSpeeds.byteLength +
      this.snowSizes.byteLength + this.snowPhases.byteLength;
    const firePixelBytes = this.fireSimulation?.targets.reduce((sum, target) => sum + target.width*target.height*4, 0) || 0;
    this.onStats({
      fps: this.measuredFps, scale: this.adaptive.scale,
      particles: this.fallingSnowEnabled() ? this.adaptive.particles : 0, snowBytes, firePixelBytes,
      treeBytes: this.treeScene?.branchMatrixBytes || 0, passes: this.post.passCount
    });
  }
  schedule() {
    if (!this.running || !this.visible || this.sceneId === 'photo' || this.frame || this.timer) return;
    const delay = this.last ? Math.max(0, 1000 / this.settings.fps - (performance.now() - this.last) - 4) : 0;
    if (delay > 0) this.timer = setTimeout(() => { this.timer = 0; this.schedule(); }, delay);
    else this.frame = requestAnimationFrame(t => this.tick(t));
  }
  cancelScheduled() {
    if (this.frame) cancelAnimationFrame(this.frame);
    if (this.timer) clearTimeout(this.timer);
    this.frame = 0; this.timer = 0;
  }
  tick(now) {
    this.frame = 0;
    if (!this.running || !this.visible) return;
    if (!this.last) this.last = now;
    const elapsed = now-this.last;
    const interval = 1000/this.settings.fps;
    if (elapsed >= interval) {
      const dt = Math.min((this.lastRendered ? now-this.lastRendered : elapsed)/1000,.1);
      this.lastRendered = now; this.last = now - (elapsed % interval); this.time += dt;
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
      if (this.fallingSnowEnabled()) {
        advanceSnow({ positions: this.snowPositions, speeds: this.snowSpeeds, phases: this.snowPhases },
          this.sceneId, dt, this.time, this.settings.snowSpeed, this.settings.wind, this.forest?.snowObstacles);
        this.snowGeometry.attributes.position.needsUpdate = true;
      }
      this.render();
      if (!this.sampleStart) this.sampleStart = now;
      this.sampleFrames++;
      if (now - this.sampleStart >= 5000) {
        const fps = this.sampleFrames * 1000 / (now - this.sampleStart);
        if (this.settings.automatic) {
          this.adaptive = adaptPerformance(this.adaptive, fps, this.settings.fps, { ...this.settings, snow: this.fallingSnowEnabled() });
          this.resizeSnow(this.fallingSnowEnabled() ? this.adaptive.particles : 0);
          this.resize();
        }
        this.measuredFps = fps;
        this.reportStats();
        this.sampleStart = now; this.sampleFrames = 0;
      }
    }
    this.schedule();
  }
  animateFireplace(dt) {
    this.combustionTimer -= dt;
    if (this.combustionTimer <= 0) {
      this.combustionTarget = .8 + Math.random()*.4;
      this.combustionTimer = .25 + Math.random()*.55;
    }
    this.combustion += (this.combustionTarget-this.combustion)*(1-Math.exp(-dt*4));
    this.fireMaterial.uniforms.time.value = this.time;
    this.fireMaterial.uniforms.strength.value = this.settings.fireStrength * this.combustion;
    if (this.fireSimulation) {
      this.fireSimulation.step(dt, this.time, this.settings.fireStrength * this.combustion, this.settings.wind);
      this.fireMaterial.uniforms.fluid.value = this.fireSimulation.texture;
    }
    this.embers?.update(dt, this.settings.fireStrength * this.combustion, this.settings.wind);
    this.updateFireLighting();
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
    this.running = value; this.last = 0; this.lastRendered = 0; this.sampleStart = 0; this.sampleFrames = 0;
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
    this.photoToken = null;
    this.photoTexture?.dispose(); this.photoTexture = null; this.photoIndex = null;
    this.embers?.dispose(); this.embers = null;
    this.fireSimulation?.dispose(); this.fireSimulation = null;
    this.envTarget?.dispose(); this.envTarget = null; this.envMood = null;
    const geometries = new Set(), materials = new Set();
    this.scene.traverse(obj => {
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material) (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(m => materials.add(m));
      if (obj.isInstancedMesh) obj.dispose();
      if (obj.isLight && obj.shadow) obj.shadow.dispose();
    });
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
    this.textures?.dispose(); this.textures = null;
    this.scene.environment = null;
    this.scene.clear();
    this.fire = null; this.fireMaterial = null; this.forest = null; this.treeScene = null; this.moon = null; this.fireplace = null;
    this.roomDetails = null;
    this.fireLight = null; this.emberMaterial = null; this.burningLogs = null;
    this.snow = null; this.snowGeometry = null;
    this.snowPositions = null; this.snowSpeeds = null; this.snowSizes = null; this.snowPhases = null;
  }
  dispose() {
    this.running = false; this.cancelScheduled(); this.resizeObserver?.disconnect();
    if (this.onVisibility) document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.onContextLost) this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.disposeScene(); this.post.dispose(); releasePmrem(this.renderer); this.renderer.dispose();
  }
}
