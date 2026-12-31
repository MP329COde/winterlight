import { setLightProgram } from './lighting.js';
import * as THREE from 'three';
import './shadow-filter.js';
import './specular-filter.js';
import { adaptPerformance } from './performance.js';
import { FramePacer } from './frame-pacing.js';
import { createCloudLayer } from './clouds.js';
import { SNOW_COLORS, programAt } from './weather.js';
import { DROPS_PER_PARTICLE, createRain, lightningLevel } from './rain.js';
import { garlandKey, garlandedData } from './garland-style.js';
import { setWetness } from './wetness.js';
import { createWorkQueue } from './work-queue.js';
import { hearthFinishIds } from './hearth.js';
import { FLAKES_PER_PARTICLE, createSnowBuffers, obstacleSignature, rebaseSnow, snowClock, snowDomain, snowHeightField } from './snow.js';
import { snowSparkleUniforms } from './materials.js';
import { createSnowShelter } from './snow-shelter.js';
import { createSnowMaterial, snowFieldTexture } from './snow-material.js';
import { updateEmberGlow } from './ember-glow.js';
import { FireSimulation } from './fire-simulation.js';
import { EmberSystem } from './embers.js';
import { createForestScene } from './forest-scene.js';
import { createChristmasTreeScene } from './christmas-tree-scene.js';
import { createWinterNightScene } from './winter-night-scene.js';
import { createFireplaceScene, candleBurnFraction } from './fireplace-scene.js';
import { TextureLibrary, canPrefetchTextures, planTextures, prefetchTextures, releasePrefetched } from './textures.js';
import { sceneTexturePlan } from './scene-textures.js';
import { PostPipeline } from './post-processing.js';
import { exteriorEnvironment, interiorEnvironment, releasePmrem } from './sky.js';
import { referenceFor, referenceIndex, sceneKind, createReferenceElements } from './reference-scenes.js';
import { firePulse } from './lighting.js';
import { createLightRig } from './light-rig-runtime.js';
import { advanceTravel, followWind, windAt, windUniforms } from './wind.js';
import { hasOverlay, visualKey, withoutOverlay } from './photo-bake.js';
import { applyPhotoLook } from './photo-look.js';
import { PhotoLive } from './photo-live.js';
import { FloorReflection } from './floor-reflection.js';
import { setEffects } from './render-effects.js';
import { setAirDust } from './air-dust.js';
import { liveSettings } from './photo-light.js';
import { PhotoPlayer } from './photo-player.js';
import { releaseSceneGpu } from './scene-gpu.js';
import { createPersonalizer } from './personal.js';
import { findShipped, markBroken } from './photo-store.js';
import { createEmptyBase, createSceneOverlay } from './scene-overlay.js';
import { setWindowsOpen, toggleAt } from './openable.js';
import { applyBaseWindows } from './base-casements.js';
import { sceneDataFor } from './scene-registry.js';
import { customizedData } from './scene-custom.js';
import { decorModels, decorParams, resolveDecorSettings } from './decor-models.js';
import { cocoaSteamStrength } from './life-common.js';
import { setSnowDepth, snowDepthUniforms, snowRise, snowStyleLook } from './snow-accumulation.js';
import { compactDisplay, liteRendering, photoLiveEnabled } from './settings.js';
import { mergeStaticMeshes } from './static-merge.js';
import startupManifest from './startup-textures.json' with { type: 'json' };

// Identité de chaque neige intégrée (facteurs sur les réglages ; « flakes » = rendu de référence) :
// poudre = nombreux petits flocons fins et rapides, cristaux = moins nombreux, plus gros et scintillants.
const FLAKE_LOOKS = {
  flakes: { size: 1, density: 1, fallSpeed: 1, sway: 1 },
  powder: { size: .5, density: 2, fallSpeed: 1.6, sway: .6 },
  crystals: { size: 1.8, density: .45, fallSpeed: .75, sway: 1.3 }
};
// Paramètres effectifs de la neige : base intégrée × paramètres du modèle choisi.
function flakeLook(settings) {
  const params = decorParams(settings, 'flakeModel'), look = FLAKE_LOOKS[settings.flakeModel] ?? FLAKE_LOOKS.flakes;
  // Style de flocons (snowStyle) : multiplie taille, densité, vitesse et balancement ; 'fluffy' est neutre.
  const style = snowStyleLook(settings.snowStyle);
  return { size: look.size * params.size * style.size, density: look.density * params.density * style.density,
    fallSpeed: look.fallSpeed * params.fallSpeed * style.speed, sway: look.sway * params.sway * style.sway,
    drift: style.drift, color: params.color };
}

const shadowSizes = { low: 512, medium: 1024, high: 2048 };
// Textures de la première scène : générées dans les workers pendant que l'interface s'affiche, au lieu de
// bloquer le fil principal pendant la construction (plus de dix secondes pour les fonds les plus riches).
export function prefetchStartupTextures(settings) {
  const plan = sceneTexturePlan(settings.scene, settings.textureQuality);
  return plan ? prefetchTextures(plan).catch(() => {}) : Promise.resolve();
}
// Réglages de modèle : leur changement peut créer des matériaux (donc des programmes) nouveaux.
const MODEL_KEYS = [...Object.keys(decorModels), 'treeModel', 'treeStandModel'];
const INTERIOR = new Set(['fireplace', 'cabin', 'tree']);

export class Engine {
  constructor(canvas, settings, onError, onStats = () => {}) {
    this.canvas = canvas;
    // Modèles du décor résolus une fois : chaque famille vaut sa base intégrée, decorParams porte
    // les paramètres du modèle (un id personnalisé se construit exactement comme sa base).
    const requested = settings;
    settings = resolveDecorSettings(settings);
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
    // Mode photographique : state = off | loading | ready | unavailable | error. Les boucles sont
    // précalculées au build et livrées ; l'application ne précalcule jamais (voir photo-store.js).
    this.photo = { state: 'off', key: null, progress: 0, source: null, player: null, token: 0, exact: true, variant: null };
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
    // Tranche du panorama rendue par cette fenêtre (mode « étendre », voir setViewSpan).
    this.viewSpan = null;
    this.work = createWorkQueue();
    this.rig = createLightRig();
    this.photoLive = new PhotoLive();
    this.floorReflection = new FloorReflection();
    try {
      this.buildSelectedScene(settings);
      this.apply(requested);
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
      this.listenOpenings(canvas);
      this.onVisibility = () => {
        this.visible = !document.hidden; this.pacer.reset(); this.sampleStart = 0; this.sampleFrames = 0;
        if (!this.visible) this.cancelScheduled();
        else if (this.running) this.schedule();
        else this.renderStill();
        this.syncPhotoPlayback();
      };
      document.addEventListener('visibilitychange', this.onVisibility);
      this.onContextLost = e => {
        e.preventDefault(); this.wasRunning = this.running; this.running = false; this.cancelScheduled();
        onError('Le contexte graphique a été perdu.');
      };
      // Three.js recrée seul ses ressources : le rendu reprend là où il s'était arrêté.
      this.onContextRestored = () => {
        if (this.disposed) return;
        // Les copies des textures sont jetées une fois sur le GPU (src/textures.js) : la scène et la carte
        // d'environnement sont reconstruites, sinon murs et sols restaient noirs.
        this.envTarget?.dispose(); this.envTarget = null; this.envMood = null;
        this.shelter?.dispose(); this.shelter = null;
        this.post.disposePasses();
        this.builtKey = null;
        try { this.apply(this.requested); } catch (error) { this.onError?.(String(error?.message || error)); }
        this.resize(true);
        this.running = this.wasRunning ?? true;
        this.pacer.reset();
        if (this.running) this.schedule(); else this.renderStill();
      };
      canvas.addEventListener('webglcontextlost', this.onContextLost);
      canvas.addEventListener('webglcontextrestored', this.onContextRestored);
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
    // Intérieurs : seul le rendu allégé (qualité basse sans post-traitement ni ombres : profils télé, économie,
    // minimal) change la géométrie (boules, pelage du chat) ; un réglage isolé de la qualité des arbres se règle
    // sans reconstruire.
    const trees = ['forest', 'night', 'cabin'].includes(kind) ? settings.treeQuality
      : kind === 'tree' ? settings.treeQuality + (liteRendering(settings) ? '-lite' : '')
      : settings.treeQuality === 'low' && liteRendering(settings) ? 'lite' : '';
    return [settings.scene, settings.scene === 'photo' ? settings.photoIndex : '', settings.textureQuality, trees].join('|');
  }

  buildSelectedScene(settings) {
    this.textures = new TextureLibrary(settings.textureQuality, {
      onLoad: () => {
        this.renderer.shadowMap.needsUpdate = true;
        // En pause, l'image fixe est redessinée quand les textures arrivent (regroupées).
        this.renderStillSoon();
      },
      onError: this.onError
    });
    this.builtKey = this.buildKey(settings);
    this.builtQuality = { textureQuality: settings.textureQuality, treeQuality: settings.treeQuality };
    // Demandes de textures de cette construction (complétées par les décors appliqués ensuite) :
    // un retour à cette qualité prépare exactement les mêmes jeux.
    (this.textureManifests ??= new Map()).set(this.builtKey, { requests: this.textures.requests, size: this.textures.size });
    this.sceneKind = sceneKind(settings);
    this.needsWarmup = true;
    const options = { textures: this.textures, quality: settings.treeQuality, settings,
      seed: (referenceIndex(settings) ?? -1) + 1,
      // Sapins de base retirés par la scène (convertis ou supprimés dans l'éditeur).
      hiddenBase: (this.sceneDataOverride ?? sceneDataFor(settings))?.hiddenBase ?? [] };
    if (this.sceneKind === 'forest') {
      this.forest = createForestScene(this.scene, options);
      this.moon = this.forest.moonlight;
    } else if (this.sceneKind === 'night') {
      this.forest = createWinterNightScene(this.scene, options);
      this.moon = this.forest.moonlight;
    } else if (this.sceneKind === 'tree') {
      this.treeScene = createChristmasTreeScene(this.scene, settings.treeQuality, options);
      this.moon = this.treeScene.keyLight;
    } else if (this.sceneKind === 'empty') {
      this.studio = createEmptyBase(this.scene, options);
      this.moon = this.studio.moon;
    } else {
      const cabin = this.sceneKind === 'cabin';
      this.fireplace = createFireplaceScene(this.scene, { ...options, cabin });
      // Finitions de cheminée : leurs textures sont générées après l'affichage, une par image (tick),
      // pour qu'un changement de finition ne fige pas le fil principal (environ 100 ms chacune).
      this.work.clear();
      const prepareHearth = this.fireplace.prepareHearth;
      if (prepareHearth) for (const id of hearthFinishIds) this.work.push(() => prepareHearth(id));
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
    // Rendu allégé : la cabane lointaine (plus de 150 appels de dessin, vue par la fenêtre ou au fond de la
    // clairière) est assemblée en quelques maillages. Jamais dans l'éditeur, où ses parties se sélectionnent.
    if (settings.treeQuality === 'low' && !this.editing) {
      this.scene.traverse(object => { if (object.name === 'life-distant-cabin' && !object.isInstancedMesh && !object.userData.mergedStatic) { object.userData.mergedStatic = true; mergeStaticMeshes(object); } });
    }
    if (INTERIOR.has(this.sceneKind) && !liteRendering(settings)) this.floorReflection.attach(this.scene);
    // Scène décrite en données (content/scenes) : éléments ajoutés, masqués ou déplacés.
    this.createOverlay(settings);
    this.createSnow();
  }

  // Données de scène complétées par la page « Décor » de l'application (jamais dans l'éditeur).
  sceneOverlayData(settings) {
    const data = this.sceneDataOverride ?? sceneDataFor(settings);
    return this.editing ? data : garlandedData(customizedData(data, settings), settings);
  }

  // Le décor personnalisé a changé sans reconstruction de la scène : seuls les éléments touchés sont refaits.
  customSignature(settings) { return this.editing ? 'null' : JSON.stringify(settings.sceneCustom ?? null) + garlandKey(settings); }
  syncCustom(settings) {
    const key = this.customSignature(settings);
    if (key === this.customKey) return;
    this.customKey = key;
    if (this.editing) return;
    const data = this.sceneOverlayData(settings);
    if (!this.overlay) { if (data) this.createOverlay(settings, data); }
    else this.overlay.sync(data);
    this.shelterDirty = true; this.needsWarmup = true;
  }

  createOverlay(settings, data = this.sceneOverlayData(settings)) {
    this.customKey = this.customSignature(settings);
    this.overlay?.dispose();
    this.overlay = data || this.editing ? createSceneOverlay(this.scene, {
      textures: this.textures, settings, data, editor: !!this.editing, onError: this.onError,
      onLoad: () => { if (!this.editing) applyPhotoLook(this.scene, this.sceneKind); if (this.wet) setWetness(this.scene, this.wet, this.wetSpots); this.renderer.shadowMap.needsUpdate = true; this.shelterDirty = true; this.relight(); this.renderStillSoon(); }
    }) : null;
    this.shelterDirty = true;
  }
  // Caméra fixe de la scène, ou celle définie dans ses données (tournée de cameraAngle autour de la cible).
  applySceneCamera(settings, angle) {
    const camera = this.overlay?.data?.camera;
    this.camera.fov = camera?.fov ?? 40;
    this.camera.updateProjectionMatrix();
    if (!camera) return;
    const [x, y, z] = camera.position, [tx, ty, tz] = camera.target;
    const dx = x - tx, dz = z - tz;
    this.setCamera(tx + dx * Math.cos(angle) + dz * Math.sin(angle), y, tz + dz * Math.cos(angle) - dx * Math.sin(angle), tx, ty, tz);
  }
  snowKind() { return this.sceneKind === 'empty' ? 'forest' : this.sceneKind; }
  // Bloc « weather » de la scène : où la neige tombe (snowArea) et la pièce où elle ne tombe pas (shelter).
  sceneWeather() { return (this.sceneDataOverride ?? sceneDataFor(this.settings))?.weather ?? null; }
  snowVolume() { return this.sceneWeather()?.snowArea ?? this.snowKind(); }

  // Nuages ajoutés sur un extérieur qui n'en a pas (forêt, fond vide) quand l'utilisateur les demande.
  applyClouds(settings) {
    const wanted = settings.cloudsEverywhere && settings.clouds && !this.forest?.cloudLayer && (this.sceneKind === 'forest' || this.sceneKind === 'empty');
    if (!wanted) {
      if (this.extraClouds) { this.scene.remove(this.extraClouds.mesh); this.extraClouds.mesh.geometry.dispose(); this.extraClouds.material.dispose(); this.extraClouds = null; }
      return;
    }
    if (!this.extraClouds) { this.extraClouds = createCloudLayer(); this.scene.add(this.extraClouds.mesh); this.needsWarmup = true; }
    this.extraClouds.apply(settings);
  }
  // Programme météo : valeurs de l'instant, appliquées par-dessus les réglages (rien pendant un précalcul).
  updateProgram() {
    const settings = this.settings;
    if (this.baking || !settings.weatherProgram?.length) return;
    // Les éclairs et la pluie du programme suivent les mêmes valeurs de l'instant.
    const now = programAt(settings.weatherProgram, this.time, settings, settings.weatherLoop);
    const values = this.weatherNow = { ...settings, ...now };
    const uniforms = this.snow.material.uniforms;
    uniforms.acrossSpread.value = values.snowfallEdges;
    this.setSnowDensity(this.adaptive.particles * Math.min(1, values.snowAmount / this.peakSnow(settings)));
    this.setRainDensity(values.rainAmount);
    this.setWet(values.rainAmount);
    const layer = this.forest?.cloudLayer ?? this.extraClouds;
    if (layer) layer.weather(decorParams(settings, 'cloudModel'), values);
    if (this.scene.fog?.isFogExp2 && 'fogDensity' in now) { this.scene.fog.density = values.fogDensity; uniforms.fogDensity.value = values.fogDensity; }
  }
  // Quantité de flocons la plus forte demandée : les tampons sont créés à cette taille.
  peakSnow(settings) {
    return Math.max(.01, settings.snowAmount ?? 1, ...(settings.weatherProgram ?? []).map(step => step.snowAmount ?? 0));
  }
  peakRain(settings) {
    return Math.max(settings.rainAmount ?? 0, ...(settings.weatherProgram ?? []).map(step => step.rainAmount ?? 0));
  }
  rainEnabled() { return this.sceneKind !== 'tree' && this.peakRain(this.settings) > 0; }
  precipitationEnabled() { return this.fallingSnowEnabled() || this.rainEnabled(); }
  // Pluie : créée seulement quand on la demande (aucun coût sinon), à la taille de la plus forte averse.
  applyRain(settings) {
    const capacity = this.rainEnabled() ? Math.round(settings.particles * DROPS_PER_PARTICLE * this.peakRain(settings)) : 0;
    if (this.rain && this.rain.capacity !== capacity) { this.scene.remove(this.rain.object); this.rain.dispose(); this.rain = null; }
    if (capacity && !this.rain) { this.rain = createRain(capacity, this.snow.material.uniforms); this.scene.add(this.rain.object); this.needsWarmup = true; }
    this.setRainDensity(settings.rainAmount);
    // Éclairs : une lumière froide ajoutée aux extérieurs, éteinte entre deux coups.
    const storm = !INTERIOR.has(this.sceneKind) && Math.max(settings.lightning, ...(settings.weatherProgram ?? []).map(step => step.lightning ?? 0)) > 0;
    if (storm && !this.bolt) {
      this.bolt = new THREE.DirectionalLight(0xbfd0ff, 0);
      this.bolt.name = 'lightning'; this.bolt.position.set(-8, 14, -6);
      this.scene.add(this.bolt); this.needsWarmup = true;
    } else if (!storm && this.bolt) { this.scene.remove(this.bolt); this.bolt.dispose(); this.bolt = null; this.needsWarmup = true; }
  }
  setRainDensity(amount) {
    if (!this.rain) return;
    this.rain.setDensity(this.adaptive.particles * DROPS_PER_PARTICLE * amount);
  }
  // Intérieurs exceptés : la pluie ne mouille que les scènes en plein air.
  setWet(level) {
    if (!this.scene) return;
    const amount = this.settings?.wetAmount ?? 1, spots = this.settings?.wetSpots ?? 1;
    const wet = INTERIOR.has(this.sceneKind) ? 0 : Math.round(Math.min(1, level || 0) * amount * 10) / 10;
    if (wet === (this.wet ?? 0) && spots === this.wetSpots) return;
    this.wet = wet; this.wetSpots = spots;
    setWetness(this.scene, wet, spots);
  }
  updateStorm() {
    const level = lightningLevel(this.time, (this.weatherNow ?? this.settings).lightning);
    if (this.bolt) this.bolt.intensity = level * 3.5;
    if (this.rain) this.rain.uniforms.flash.value = level;
    const clouds = this.forest?.cloudLayer ?? this.extraClouds;
    if (clouds) clouds.material.uniforms.flash.value = INTERIOR.has(this.sceneKind) ? 0 : level * .5;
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
    this.scene.environmentIntensity = settings.envIntensity * (exterior ? .5 : .3);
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
    this.snowVolumeKey = null;
    this.snowFieldKey = null;
    this.snow = new THREE.Points(this.snowGeometry, createSnowMaterial());
    // Texture d'attente des hauteurs : remplacée ensuite, elle restait sinon sans propriétaire.
    this.snowPlaceholder = this.snow.material.uniforms.field.value;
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
    const area = this.sceneWeather()?.snowArea;
    const domain = snowDomain(area ?? this.sceneKind);
    uniforms.domain.value.set(domain.minX, domain.maxX - domain.minX, domain.minZ, domain.maxZ - domain.minZ);
    uniforms.heights.value.set(domain.top, domain.bottom);
    const outdoors = this.sceneKind === 'forest' || this.sceneKind === 'night';
    const useField = this.precipitationEnabled() && (outdoors || this.snowObstacles.length > 0);
    uniforms.useField.value = useField ? 1 : 0;
    if (!useField) return;
    const key = obstacleSignature(this.sceneKind, this.snowObstacles) + JSON.stringify(area ?? '');
    if (key === this.snowFieldKey) return;
    this.snowFieldKey = key;
    this.snowField = snowHeightField(area ?? this.sceneKind, this.snowObstacles);
    const previous = uniforms.field.value;
    uniforms.field.value = snowFieldTexture(this.snowField);
    previous.dispose();
  }
  // Toits et objets ajoutés, vus du dessus : refait quand les éléments changent (dans l'éditeur, où ils se
  // déplacent sans prévenir le moteur, toutes les deux secondes au plus).
  updateSnowShelter() {
    const uniforms = this.snow.material.uniforms, root = this.overlay?.root;
    const outdoors = this.sceneKind === 'forest' || this.sceneKind === 'night' || this.sceneKind === 'empty';
    if (!root || !outdoors || !this.precipitationEnabled()) { uniforms.useRoofs.value = 0; return; }
    const stale = this.editing && Math.abs(this.time - (this.shelterAt ?? -Infinity)) > 2;
    if (!this.shelterDirty && !stale && uniforms.useRoofs.value) return;
    this.shelterDirty = false; this.shelterAt = this.time;
    this.shelter ??= createSnowShelter();
    this.shelter.update(this.renderer, this.scene, root, snowDomain(this.sceneWeather()?.snowArea ?? this.sceneKind));
    uniforms.roofs.value = this.shelter.texture;
    uniforms.useRoofs.value = 1;
  }
  // Densité affichée (adaptation de qualité) sans réallouer les tampons.
  setSnowDensity(particles) {
    this.snowGeometry.setDrawRange(0, Math.min(this.snowSpeeds.length, this.snowCount(particles)));
  }
  // Nombre de flocons pour un niveau de particules, densité du modèle de neige comprise.
  snowCount(particles) {
    const amount = this.peakSnow(this.settings);
    return Math.round(particles * FLAKES_PER_PARTICLE * flakeLook(this.settings).density * amount);
  }
  apply(requested) {
    // Réglages propres à une scène décrite en JSON (éditeur) : ils complètent ceux de l'utilisateur.
    const sceneSettings = (this.sceneDataOverride ?? sceneDataFor(requested))?.settings;
    if (sceneSettings && Object.keys(sceneSettings).length) requested = { ...requested, ...sceneSettings };
    // En mode photographique, la scène 3D n'est qu'un repli (aucune boucle livrée) : elle garde la
    // qualité temps réel de l'utilisateur. La qualité maximale est réservée au précalcul du build.
    // `requested` (ids choisis, personnalisés compris) reste celui que l'éditeur réapplique ;
    // scènes et builders reçoivent les réglages résolus (bases intégrées + decorParams).
    let settings = resolveDecorSettings(requested);
    this.requested = requested;
    if (this.deferScene(settings)) return;
    const interim = this.deferRebuild(settings);
    if (interim) settings = resolveDecorSettings({ ...requested, ...interim });
    const previous = this.settings;
    const resetAdaptive = !this.settings || ['scene', 'photoIndex', 'scale', 'particles', 'fps', 'automatic', 'ao'].some(key => settings[key] !== this.settings[key]);
    // Un changement de scène seul (rotation du mode télé) garde ce que l'adaptation a appris de la machine.
    const learned = this.settings && this.adaptive && ['scale', 'particles', 'fps', 'automatic', 'ao'].every(key => settings[key] === this.settings[key]) ? this.adaptive : null;
    if (settings.scene !== this.sceneId || this.buildKey(settings) !== this.builtKey) {
      this.retainPrograms();
      this.disposeScene();
      this.scene = new THREE.Scene();
      this.sceneId = settings.scene;
      this.buildSelectedScene(settings);
      this.overlayLights = false;
      if (this.prefetch) { this.prefetch = null; releasePrefetched(); }
    }
    this.settings = settings;
    setEffects(settings);
    setLightProgram(settings.lightProgram);
    if (resetAdaptive || !this.adaptive) {
      this.adaptive = learned ? { ...learned, slowSamples: 0, fastSamples: 0 } : { scale: settings.scale, particles: settings.particles, fps: settings.fps, slowSamples: 0, fastSamples: 0 };
      this.sampleStart = 0; this.sampleFrames = 0;
      this.measuredFps = null;
    }
    this.setWet(0);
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
      this.forest.setFootprints?.(settings.footprints);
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
    if (this.studio) this.setCamera(Math.sin(angle) * 8, 3.2, Math.cos(angle) * 8, 0, 1.2, 0);
    this.applySceneCamera(settings, angle);
    this.applyClouds(settings);
    this.syncCustom(settings);
    this.overlay?.apply(settings);
    // Fenêtres des décors de base (forme, matériau, vitrage) et réglage « fenêtres ouvertes ».
    if (applyBaseWindows(this.scene, settings) && previous) this.needsWarmup = true;
    setWindowsOpen(this.scene, settings.windowsOpen);
    // Prénom sur un cadeau et photo dans le cadre (src/personal.js) ; la photo arrive en différé.
    this.personalizer ??= createPersonalizer();
    this.personalizer.apply(this.scene, settings, () => { this.renderer.shadowMap.needsUpdate = true; if (!this.running) this.renderStill(); });
    this.applyLite(settings);
    if (!this.editing) applyPhotoLook(this.scene, this.sceneKind);
    // Studio de lumière : posé en dernier, il voit la scène complète.
    if (this.rigScene !== this.scene) { this.rig.attach(this.scene); this.rigScene = this.scene; }
    const relit = this.rig.set(settings.lightRig, settings);
    if (relit.shaders && this.settings) this.needsWarmup = true;
    if (relit.shadows) this.renderer.shadowMap.needsUpdate = true;
    this.relight();
    // Changement de scène sur une machine déjà connue pour peiner : la version réduite d'emblée.
    this.reducing = null;
    const reduced = this.photoStrained();
    if (previous && reduced !== !!this.photoReduced && photoLiveEnabled(settings)) this.needsWarmup = true;
    this.photoReduced = reduced;
    // Lumière photo mise ou retirée par le profil : les programmes changent, compilés sans bloquer.
    if (previous && photoLiveEnabled(previous) !== photoLiveEnabled(settings)) this.needsWarmup = true;
    this.applyPost();
    // Ombres statiques : la géométrie ne bouge pas (hors sapins au vent), les cartes
    // d'ombre ne sont recalculées qu'après un changement de réglage.
    this.renderer.shadowMap.autoUpdate = !!this.forest && settings.landscapeTrees && settings.treeMotion && settings.wind !== 0;
    this.renderer.shadowMap.needsUpdate = true;
    const flake = flakeLook(settings);
    this.snow.material.uniforms.sizeScale.value = settings.snowSize * flake.size;
    this.snow.material.uniforms.swayScale.value = flake.sway * settings.snowSway;
    this.snow.material.uniforms.snowTint.value.set(flake.color).multiply(new THREE.Color(SNOW_COLORS[settings.snowColor]));
    this.snow.material.uniforms.flakeStyle.value = { flakes: 0, powder: 1, crystals: 2 }[settings.flakeModel];
    const source = this.cabin?.outside || this.moon;
    const snowUniforms = this.snow.material.uniforms;
    if (source) {
      const light = snowUniforms.snowLight.value.copy(source.color).multiplyScalar(.25 + Math.min(source.intensity, 2) * .28);
      // De jour, un flocon reçoit surtout la lumière du ciel : éclairé par le seul soleil chaud, il virait au brun.
      const sky = { day: .9, dawn: .45 }[settings.skyMood] ?? 0;
      if (sky && this.scene.fog && this.forest) {
        const tone = this.scene.fog.color, peak = Math.max(tone.r, tone.g, tone.b, 1e-3);
        light.lerp(new THREE.Color(tone.r / peak, tone.g / peak, tone.b / peak).lerp(new THREE.Color(1, 1, 1), .25), sky);
      }
    }
    snowUniforms.fogDensity.value = this.scene.fog?.density ?? 0;
    if (this.scene.fog) snowUniforms.fogColor.value.copy(this.scene.fog.color);
    this.snow.visible = this.fallingSnowEnabled();
    this.snow.material.uniforms.acrossSpread.value = settings.snowfallEdges;
    const volume = JSON.stringify(this.snowVolume());
    if (volume !== this.snowVolumeKey) { this.snowVolumeKey = volume; this.snowPositions = new Float32Array(); this.snowSpeeds = new Float32Array(); this.snowSizes = new Float32Array(); this.snowPhases = new Float32Array(); }
    this.resizeSnow(this.fallingSnowEnabled() ? this.snowCount(settings.particles) : 0);
    this.setSnowDensity(this.adaptive.particles);
    this.snowObstacles = [...(this.forest?.snowObstacles ?? []), ...(this.reference?.snowObstacles ?? [])];
    this.updateSnowField();
    // Aussi à l'arrêt : sans cela, l'abri et le brouillard d'une scène en pause restaient ceux d'avant.
    this.updateShelter();
    this.shelterDirty = true;
    this.updateSnowAccumulation();
    this.snowDepthAt = this.time;
    this.updateSnowMotion(0);
    this.applyRain(settings);
    this.updateStorm();
    this.setWet(settings.rainAmount);
    this.snow.material.uniforms.focusDistance.value = Math.max(1, this.camera.position.distanceTo(this.cameraTarget));
    // Ombres activées ou coupées : tous les programmes changent de clé ; ils sont compilés sans
    // bloquer, comme ceux d'une nouvelle scène, au lieu de figer le premier rendu.
    if (previous && previous.shadows !== settings.shadows) this.needsWarmup = true;
    // Changement de modèle (sapin, cheminée, bougies…) : ses matériaux demandent de nouveaux programmes.
    // Ils sont compilés en tâche de fond ici ; sinon le premier rendu les lie sur le fil principal (1 à 2 s).
    if (previous && MODEL_KEYS.some(key => previous[key] !== settings[key])) this.needsWarmup = true;
    if (this.needsWarmup) this.warmup();
    // Lancer la compilation avant un rendu fixe : sinon resize() pouvait dessiner la scène
    // avec les nouveaux shaders de façon synchrone et bloquer l'éditeur plusieurs secondes.
    this.resize(true);
    this.updatePhotographic(requested);
    this.reportStats();
    this.schedule();
  }
  // Changement de fond pendant l'animation : l'ancienne scène reste affichée et animée pendant que les textures
  // de la nouvelle sont calculées dans les workers ; elle est construite ensuite, sur un cache chaud.
  deferScene(settings) {
    if (!this.builtKey || settings.scene === this.sceneId || this.editing || this.baking || this.disposed ||
        !this.running || !this.visible || !canPrefetchTextures()) return false;
    const key = `${settings.scene}|${settings.textureQuality}`;
    if (this.prefetch?.key === key) return !this.prefetch.ready;
    const plan = sceneTexturePlan(settings.scene, settings.textureQuality);
    if (!plan) return false;
    if (this.prefetch) releasePrefetched();
    const prefetch = this.prefetch = { key, ready: false };
    prefetchTextures(plan).catch(() => {}).then(() => {
      if (this.prefetch !== prefetch || this.disposed) return;
      prefetch.ready = true;
      try { this.apply(this.requested); } catch (error) { this.onError?.(String(error?.message || error)); }
    });
    return true;
  }
  // Changement de qualité seule (résolution des textures, détail des arbres) : la reconstruction
  // coûtait jusqu'à plusieurs secondes de fil principal bloqué, presque toutes passées à générer
  // les textures procédurales. L'ancienne scène reste affichée et animée, les autres réglages du
  // profil (définition, ombres, post-traitement, particules…) s'appliquent tout de suite, et les
  // textures de la nouvelle qualité sont générées dans des workers ; la reconstruction suit, sur un
  // cache chaud, avec exactement le même résultat. Renvoie la qualité intérimaire, ou null.
  deferRebuild(settings) {
    const built = this.builtQuality, key = this.buildKey(settings);
    if (!built || !this.textures || key === this.builtKey || this.editing || this.baking || this.disposed ||
        !canPrefetchTextures() || this.buildKey({ ...settings, ...built }) !== this.builtKey ||
        // Sapin seul : un changement de détail ne demande aucune nouvelle texture, il s'applique tout de suite.
        (this.sceneKind === 'tree' && settings.textureQuality === built.textureQuality)) {
      if (this.prefetch) { this.prefetch = null; releasePrefetched(); }
      return null;
    }
    if (this.prefetch?.key !== key) {
      if (this.prefetch) releasePrefetched();
      const manifest = this.textureManifests.get(key);
      const plan = manifest ? planTextures(manifest.requests, manifest.size, settings.textureQuality, true)
        : planTextures(this.textures.requests, this.textures.size, settings.textureQuality);
      const prefetch = this.prefetch = { key, ready: false };
      prefetchTextures(plan).catch(() => {}).then(() => {
        if (this.prefetch !== prefetch || this.disposed) return;
        prefetch.ready = true;
        try { this.apply(this.requested); } catch (error) { this.onError?.(String(error?.message || error)); }
      });
    }
    return this.prefetch.ready ? null : built;
  }
  // Nouvelle scène : ses shaders sont compilés en parallèle (KHR_parallel_shader_compile) pendant
  // que la boucle continue sans dessiner ; l'écran garde la dernière image au lieu de geler le fil
  // principal pendant la compilation synchrone du premier rendu (jusqu'à plusieurs secondes).
  // La cible courante est celle du post-traitement : les programmes compilés ont la même clé
  // (sans mappage tonal) que ceux du rendu réel et sont réutilisés tels quels.
  warmup() {
    this.needsWarmup = false;
    const token = this.warmToken = (this.warmToken || 0) + 1;
    const renderer = this.renderer, previous = renderer.getRenderTarget();
    let programs;
    try {
      renderer.setRenderTarget(this.post.composer?.renderTarget1 ?? null);
      // Les lumières de l'image à venir : sinon les programmes seraient compilés pour un autre éclairage.
      this.poseLight();
      programs = [...renderer.compile(this.scene, this.camera)]
        .map(material => renderer.properties.get(material).currentProgram).filter(Boolean);
    } catch {
      return;
    } finally {
      this.photoLive.after();
      renderer.setRenderTarget(previous);
    }
    this.warming = true;
    const started = performance.now();
    // Textures pas encore copiées sur le GPU (jusqu'à plusieurs dizaines en 1024 px, mipmaps
    // comprises) : téléversées par tranches pendant l'attente, au lieu d'alourdir le premier rendu.
    const uploads = new Set(this.textures?.items);
    this.scene.traverse(object => {
      for (const material of [object.material].flat()) {
        if (!material) continue;
        for (const value of Object.values(material)) if (value?.isTexture) uploads.add(value);
        for (const uniform of Object.values(material.uniforms ?? {})) if (uniform?.value?.isTexture) uploads.add(uniform.value);
      }
    });
    const pending = [...uploads].filter(texture => texture.version > 0 && !texture.isRenderTargetTexture &&
      !texture.isDepthTexture && !texture.isFramebufferTexture && !texture.isCubeTexture &&
      !texture.isData3DTexture && !texture.isDataArrayTexture);
    // Sondage non bloquant (COMPLETION_STATUS_KHR). Une reconstruction ou la libération du moteur
    // l'interrompt ; au-delà de 8 s, le rendu reprend et compile le reste de façon synchrone.
    const poll = () => {
      if (token !== this.warmToken || this.disposed) return;
      const slice = performance.now();
      while (pending.length && performance.now() - slice < 6) {
        const texture = pending.pop();
        if (renderer.properties.get(texture).__version !== texture.version) renderer.initTexture(texture);
      }
      // Onglet masqué : les minuteries sont bridées (jusqu'à une par minute), on n'attend pas.
      // Un programme libéré entre-temps (programme absent) n'est plus à attendre : l'interroger renvoyait une
      // erreur WebGL et « jamais prêt », donc une image figée jusqu'au délai de 8 s.
      if (document.hidden || (!pending.length && programs.every(program => !program.program || program.isReady())) || performance.now() - started > 8000) {
        this.warming = false;
        if (!this.running) this.renderStill();
        return;
      }
      this.warmTimer = setTimeout(poll, 16);
    };
    poll();
  }
  setCamera(x, y, z, tx, ty, tz) {
    // Dans l'éditeur, la vue est libre : la caméra fixe de la scène n'est pas imposée.
    if (this.freeCamera) return;
    this.camera.position.set(x, y, z);
    this.cameraTarget.set(tx, ty, tz);
    this.camera.lookAt(this.cameraTarget);
  }
  // Post-traitement des réglages en cours, moins l'occlusion ambiante si l'adaptation l'a coupée.
  applyPost() {
    let settings = this.settings;
    // Profondeur de champ réservée aux salons : dehors et au chalet, elle noyait le paysage.
    if (this.sceneKind !== 'fireplace' && this.sceneKind !== 'tree') settings = { ...settings, dof: false };
    if (this.photoLight()) settings = liveSettings(settings, this.sceneKind);
    // Machine à la peine : occlusion et reflet du sol partent ensemble, au premier palier de l'adaptation.
    const spared = this.adaptive?.ao === false && settings.adaptAo !== false && !this.baking;
    settings = { ...settings, interior: INTERIOR.has(this.sceneKind), live: !!this.editing, ao: settings.ao && !spared, volumetric: liteRendering(settings) ? 0 : settings.volumetric };
    this.post.apply(this.scene, this.camera, settings);
    this.setFloorReflection(spared ? 0 : settings.floorReflection);
    setAirDust(this.scene, liteRendering(settings) ? 0 : settings.airDust, this.camera.position.distanceTo(this.cameraTarget));
    this.post.setFocus(this.camera.position.distanceTo(this.cameraTarget));
  }
  setFloorReflection(amount) {
    const s = this.settings, wanted = liteRendering(s) ? 0 : amount;
    const key = `${this.builtKey}|${wanted}|${s.ao}`;
    if (key === this.floorKey) return;
    this.floorKey = key;
    this.floorReflection.set(wanted, s.ao ? 'high' : 'medium');
  }
  // Lumières ajoutées, retirées ou déplacées : lumière photo et lumière volumétrique refont leur relevé.
  relight() { this.photoLive.invalidate(); this.post.volumetric?.invalidate(); }
  // Réglage « Douceur des ombres » : appliqué le temps de l'image, les scènes gardent leurs propres valeurs.
  softenShadows() {
    const amount = this.settings.shadowSoftness ?? 1, kept = [];
    if (amount === 1 || !this.settings.shadows) return kept;
    this.scene.traverseVisible(light => {
      if (!light.isLight || !light.castShadow || !light.shadow) return;
      kept.push([light.shadow, light.shadow.radius]); light.shadow.radius *= amount;
    });
    return kept;
  }
  // Lumière photo du temps réel : jamais pendant un précalcul ou une photo fixe, où PhotoLight prend sa place.
  photoLight() { return !this.baking && photoLiveEnabled(this.settings); }
  poseLight(reduced = !!this.photoReduced) { if (this.photoLight()) this.photoLive.before(this, reduced); }
  // L'adaptation automatique a baissé la définition ou la cadence : la lumière photo passe à sa version réduite.
  // L'occlusion ambiante coupée seule n'y suffit pas (premier palier, déjà bien plus rentable).
  photoStrained() { const a = this.adaptive, s = this.settings; return !!s.automatic && !!a && (a.scale < s.scale - .15 || a.fps < s.fps); }
  // En cours de route, le nombre de lumières change : les programmes sont compilés en tâche de fond et l'image
  // d'avant continue d'être dessinée jusqu'à ce qu'ils soient prêts. Sans retour avant un nouveau réglage : une
  // machine à la limite ne passe pas son temps à compiler.
  reducePhotoLight() {
    if (this.photoReduced || this.reducing || !this.photoLight() || !this.photoStrained()) return;
    const renderer = this.renderer, previous = renderer.getRenderTarget(), scene = this.scene;
    let programs;
    try {
      renderer.setRenderTarget(this.post.composer?.renderTarget1 ?? null);
      this.poseLight(true);
      programs = [...renderer.compile(scene, this.camera)].map(material => renderer.properties.get(material).currentProgram).filter(Boolean);
    } catch { programs = []; }
    finally { this.photoLive.after(); renderer.setRenderTarget(previous); }
    const started = performance.now(), token = this.reducing = {};
    const poll = () => {
      if (this.reducing !== token || this.disposed || this.scene !== scene) return;
      if (!programs.every(program => program.isReady()) && performance.now() - started < 8000) { this.reduceTimer = setTimeout(poll, 50); return; }
      this.reducing = null; this.photoReduced = true;
    };
    poll();
  }
  applyShadows(settings) {
    const size = shadowSizes[settings.shadowQuality];
    this.scene.traverse(object => {
      if (!object.isLight || !object.shadow) return;
      // Lumière ponctuelle : carte cubique (6 faces), plafonnée à 1024. Lampes et feu couvrent toute la
      // pièce : en dessous, les ombres se découpent en marches sur les murs. Les cartes sont figées
      // (autoUpdate) : leur taille coûte de la mémoire, presque rien par image. Le feu reste à 512 au moins.
      const target = !object.isPointLight ? size
        : Math.min(1024, object.name === 'fire-light' ? Math.max(512, size) : size);
      if (object.shadow.mapSize.x !== target) {
        object.shadow.mapSize.set(target, target);
        object.shadow.map?.dispose(); object.shadow.map = null;
      }
      if (!settings.shadows && object.shadow.map) { object.shadow.map.dispose(); object.shadow.map = null; }
    });
  }
  // Rendu allégé (télé, téléphone) : chaque lumière ponctuelle visible est évaluée par pixel dans tous les
  // matériaux standard. Les bougies (une lueur de .18) et les halos du sapin n'apportent presque rien à cette
  // distance ; les masquer garde le feu, la lune et la lampe, soit trois à six lumières de moins.
  applyLite(settings) {
    const lite = liteRendering(settings);
    let changed = false;
    this.scene.traverse(object => {
      if (!object.isPointLight) return;
      const skip = lite && (object.userData.liteSkip || object.name.startsWith('candle-light'));
      if (skip && object.visible) { object.userData.liteHidden = true; object.visible = false; changed = true; }
      else if (!skip && object.userData.liteHidden) { object.userData.liteHidden = false; object.visible = true; changed = true; }
    });
    // Le nombre de lumières change la clé de tous les programmes : compilation en tâche de fond.
    if (changed && this.lite !== undefined && this.lite !== lite) this.needsWarmup = true;
    this.lite = lite;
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
    // Rendu allégé : 8 pas (le tramage par pixel masque la différence en mouvement).
    uniforms.steps.value = liteRendering(settings) && settings.fireQuality === 'low' ? 8 : { low: 12, medium: 20, high: 32 }[settings.fireQuality];
    uniforms.smokeEnabled.value = settings.smoke ? 1 : 0;
    uniforms.smokeStrength.value = settings.smokeStrength ?? 1;
    uniforms.strength.value = settings.fireStrength * this.combustion;
    // Image fixe ou réglage modifié en pause : le vent moyen, sans attendre la prochaine image.
    this.wind = windUniforms.windGust.value = settings.wind;
    windUniforms.windTravel.value = 0;
    this.live = null;
    uniforms.wind.value = settings.wind * .5;
    uniforms.temperature.value = settings.fireColor;
    const shape = uniforms.flameShape.value;
    if (settings.flameModel === 'low') shape.set(.52, 1.18, .66);
    else if (settings.flameModel === 'lively') shape.set(1.14, .72, 1.45);
    else shape.set(1,1,1);
    // Paramètres du modèle de feu (neutres : 1 et blanc). Plus haut que la base, la boîte du feu
    // grandit vers le haut (base fixe) pour que les langues ne soient pas coupées.
    const flame = decorParams(settings, 'flameModel');
    uniforms.smokeOrigin.value.set(flame.smokeX ?? 0, flame.smokeY ?? 0, flame.smokeZ ?? 0);
    uniforms.smokeLean.value.set(flame.smokeLeanX ?? 0, flame.smokeLeanZ ?? 0);
    uniforms.smokeWidth.value = flame.smokeWidth ?? 1;
    const base = this.fire.userData.baseBox ??= { scaleY: this.fire.scale.y, y: this.fire.position.y };
    const grow = Math.max(1, flame.height);
    this.fire.scale.y = base.scaleY * grow;
    this.fire.position.y = base.y + base.scaleY * (grow - 1) / 2;
    shape.set(shape.x * flame.height / grow, shape.y * flame.width, shape.z * flame.speed);
    uniforms.flameSpread.value = flame.width;
    uniforms.flameTint.value.set(flame.color);
    uniforms.flameIntensity.value = flame.intensity;
    // La couleur de la lumière suit la température de la flamme (et la teinte du modèle).
    this.fireLight.color.setRGB(1, .42 + .14 * settings.fireColor, .14 + .16 * Math.max(0, settings.fireColor) ).multiply(uniforms.flameTint.value);
    this.fireLight.visible = lit;
    this.fireLight.castShadow = lit && settings.shadows;
    this.fireplace.tree.apply(settings);
    this.fireplace.gifts.visible = settings.treeGifts;
    this.fireplace.animateDecorations(this.time, settings.lightAnimation, settings.lights ? 1 : 0);
    this.updateFireLighting();
  }
  updateFireLighting() {
    const s = this.settings, on = this.fire.visible ? 1 : 0;
    this.fireLight.intensity = on * this.fireIntensity() * s.fireStrength * decorParams(s, 'flameModel').intensity;
    this.emberMaterial.emissiveIntensity = on * s.fireStrength * this.combustion * 1.6;
    this.burningLogs.glow.emissiveIntensity = on * s.fireStrength * this.combustion * 4;
  }
  // Mode « étendre » : la fenêtre ne montre que son écran dans un panorama réparti (span-layout.js).
  // Null rétablit l'image entière.
  setViewSpan(span) {
    const next = span ?? null;
    // Une reconstruction de cibles de rendu coûte cher : seulement si la tranche change réellement.
    if (JSON.stringify(next) === JSON.stringify(this.viewSpan)) return;
    this.viewSpan = next;
    this.resize(true);
  }
  fitCamera(aspect) {
    const span = this.viewSpan;
    if (span) {
      this.camera.aspect = span.aspect;
      this.camera.setViewOffset(span.fullWidth, span.fullHeight, span.x, span.y, span.width, span.height);
    } else {
      this.camera.aspect = aspect;
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();
  }
  resize(force = false) {
    if (this.baking) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    // Poignée de colonne tirée dans l'éditeur : l'image s'étire, elle est refaite au relâchement.
    if (!force && this.editing && document.body.classList.contains('ed-resizing')) return;
    // Plafond de pixels : borne la mémoire des cibles HDR du post-traitement
    // (un écran 5K à 150 % dépasserait sinon plusieurs centaines de Mio).
    // Écran compact (téléphone, démo) : densité plafonnée à 1,5, la définition se joue sur le réglage d'échelle.
    const wanted = Math.min(window.devicePixelRatio || 1, compactDisplay() ? 1.5 : 2) * this.adaptive.scale;
    const budget = (this.settings.maxPixels || 8.3) * 1e6;
    const ratio = Math.max(.1, Math.min(wanted, Math.sqrt(budget / (w * h))));
    const changed = w !== this.renderWidth || h !== this.renderHeight || ratio !== this.renderRatio;
    if (force || changed) {
      this.renderWidth = w; this.renderHeight = h; this.renderRatio = ratio;
      // Redimensionner le canevas l'efface : seulement si la taille change réellement, pour que
      // la dernière image reste affichée pendant une reconstruction (compilation des shaders).
      if (changed || this.renderer.getPixelRatio() !== ratio) {
        this.renderer.setPixelRatio(ratio);
        this.renderer.setSize(w,h,false);
      }
      this.post.setSize(w, h, ratio);
      this.fitCamera(w/h);
    }
    this.snow.material.uniforms.viewportHeight.value = this.canvas.height;
    this.snow.material.uniforms.pixelRatio.value = ratio;
    // Redessiner dans la foulée : sinon l'image effacée reste noire jusqu'au tour suivant.
    // Jamais pendant un préchauffage : ce rendu compilait tous les programmes sur le fil principal (plusieurs
    // secondes de gel à l'ouverture d'une scène), alors que la compilation était déjà lancée en tâche de fond.
    if (!this.running) this.renderStill(); else if (changed && !this.needsWarmup && !this.warming) this.render();
  }
  render() {
    if (this.photo.state === 'ready' && this.renderer.getRenderTarget() === null) {
      // La scène 3D n'est pas rendue pendant la lecture d'une boucle : les programmes et matériaux
      // gardés pour la reconstruction (retainPrograms) ne serviraient pas et s'accumuleraient à
      // chaque changement de scène.
      this.releaseRetained();
      this.drawPhoto(this.renderer, this.canvas.width, this.canvas.height);
      return;
    }
    this.renderFrame();
    this.afterRender?.(this.renderer, this.camera);
  }
  // Image de la boucle, puis éléments personnalisés (étiquettes, photo du cadre) rendus en temps réel par-dessus :
  // la caméra fixe de la scène 3D est la même que celle du précalcul, les éléments tombent donc au bon endroit.
  drawPhoto(renderer, width, height) {
    this.photo.player.render(renderer, width, height);
    if (hasOverlay(this.settings)) this.renderPersonalOverlay(renderer);
  }
  renderPersonalOverlay(renderer) {
    const objects = this.personalizer?.overlayObjects() ?? [];
    if (!objects.length || renderer.getRenderTarget() !== null) return;
    for (const root of objects) root.traverse(object => object.layers.enable(1));
    if (!this.overlayLights) { this.scene.traverse(object => { if (object.isLight) object.layers.enable(1); }); this.overlayLights = true; }
    const { background, fog } = this.scene, autoClear = renderer.autoClear, mask = this.camera.layers.mask;
    this.scene.background = null; this.scene.fog = null;
    this.camera.layers.set(1);
    renderer.autoClear = false;
    renderer.clearDepth();
    try { renderer.render(this.scene, this.camera); }
    finally {
      renderer.autoClear = autoClear; this.camera.layers.mask = mask;
      this.scene.background = background; this.scene.fog = fog;
    }
  }
  // Aperçu immédiat d'un éclairage pendant qu'un curseur bouge, sans repasser par tous les réglages.
  previewLightRig(value) {
    this.settings = { ...this.settings, lightRig: value };
    const relit = this.rig.set(value, this.settings);
    if (relit.shadows) this.renderer.shadowMap.needsUpdate = true;
    if (!this.running) this.renderStillSoon();
  }
  // Rendu de la scène 3D elle-même (temps réel ou sous-image d'un précalcul).
  renderFrame() {
    if (this.snow) this.updateSnowShelter();
    if (this.gpuReleased) {
      this.gpuReleased = false;
      this.renderer.shadowMap.needsUpdate = true;
      if (this.renderWidth) this.post.setSize(this.renderWidth, this.renderHeight, this.renderRatio);
    }
    if (this.fire) {
      this.fire.updateWorldMatrix(true, false);
      this.fireMaterial.uniforms.localCamera.value.copy(this.camera.position);
      this.fire.worldToLocal(this.fireMaterial.uniforms.localCamera.value);
    }
    // Un rendu vers une cible explicite (tests, captures) contourne le post-traitement.
    this.rig.before(this.time);
    let softened = [];
    try {
      this.poseLight();
      softened = this.softenShadows();
      if (this.renderer.getRenderTarget() === null) this.floorReflection.render(this.renderer, this.scene, this.camera, this.baking);
      if (this.renderer.getRenderTarget() !== null || !this.post.composer) this.renderer.render(this.scene, this.camera);
      else this.post.render(this.time);
    } finally { for (const [shadow, radius] of softened) shadow.radius = radius; this.photoLive.after(); this.rig.after(); }
    this.releaseRetained();
  }
  resizeSnow(count) {
    if (count === this.snowSpeeds.length) return;
    const buffers = createSnowBuffers(count, this.snowPositions, this.snowSpeeds, this.snowVolume(), this.snowSizes, this.snowPhases);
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
      photo: { state: this.photo.state, progress: this.photo.progress, eta: this.photo.eta ?? null, source: this.photo.source,
        width: this.photo.player?.manifest.width ?? null, height: this.photo.player?.manifest.height ?? null,
        exact: this.photo.exact, variant: this.photo.variant, error: this.photo.error ?? null, reason: this.photo.reason ?? null, hybrid: this.photo.state === 'ready' && hasOverlay(this.settings) }
    });
  }
  // Toujours rAF : un setTimeout avant rAF décale l'image d'une synchronisation au hasard
  // (saccades). Le plafond d'i/s est appliqué par le cadenceur, sur la synchronisation.
  schedule() {
    // Diffusion d'une boucle : c'est la vidéo qui cadence le rendu (une image par image décodée).
    if (this.photo.state === 'ready') return;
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
    const dt = this.pacer.frame(now, this.adaptive.fps);
    if (dt > 0) {
      if (this.photo.state === 'ready') return;
      this.advance(dt);
      // Pendant la compilation des shaders d'une nouvelle scène, la simulation avance mais
      // l'écran garde la dernière image (voir warmup).
      if (!this.warming) this.render();
      if (this.work.size) this.work.run();
      if (!this.sampleStart) { this.sampleStart = now; this.blocked = false; }
      // Blocage (construction ou compilation d'une scène) : la mesure sert à l'adaptation, pas à l'affichage.
      if (this.warming || now - (this.lastTickAt ?? now) > 1000) this.blocked = true;
      this.lastTickAt = now;
      this.sampleFrames++;
      // Adaptation automatique : mesures sur 3 s (5 s sinon), pour réagir vite sur une machine à la peine.
      if (now - this.sampleStart >= (this.settings.automatic ? 3000 : 5000)) {
        const fps = this.sampleFrames * 1000 / (now - this.sampleStart);
        if (this.settings.automatic) {
          this.adaptive = adaptPerformance(this.adaptive, fps, this.pacer.targetFps(this.adaptive.fps), { ...this.settings, snow: this.fallingSnowEnabled() });
          this.setSnowDensity(this.adaptive.particles);
          // Chaîne reconstruite seulement si sa structure change (voir PostPipeline.apply).
          this.applyPost();
          this.resize();
          this.reducePhotoLight();
        }
        // « 1 i/s » juste après l'ouverture ne disait rien de la fluidité réelle.
        this.measuredFps = this.blocked && fps < 10 ? null : fps;
        this.reportStats();
        this.sampleStart = now; this.sampleFrames = 0;
      }
    }
    this.schedule();
  }
  // Une étape de simulation : feu, fumée, braises, lumières, vent, ciel et neige.
  advance(dt) {
    this.time += dt;
    this.weatherNow = null;
    if (this.snow) this.updateProgram();
    // Vent de l'instant, commun à la neige, aux arbres, au foyer, à la fumée et aux objets.
    this.wind = windAt(this.time, (this.weatherNow ?? this.settings).wind);
    windUniforms.windGust.value = followWind(windUniforms.windGust.value, this.wind, dt);
    windUniforms.windTravel.value = advanceTravel(windUniforms.windTravel.value, windUniforms.windGust.value, dt);
    const live = this.live ??= { ...this.settings };
    live.wind = this.wind;
    if (this.fireplace) {
      this.animateFireplace(dt);
      if (this.cabin) this.cabin.sky.material.uniforms.time.value = this.time;
    } else if (this.forest) {
      this.forest.auroraMaterial.uniforms.time.value = this.time;
      this.forest.starMaterial.uniforms.time.value = this.time;
      this.forest.sky.material.uniforms.time.value = this.time;
      if (this.forest.clouds?.visible) this.forest.cloudMaterial.uniforms.time.value = this.time;
      this.forest.animateTrees(this.time, this.settings.treeMotion ? this.wind : 0);
    } else if (this.treeScene) {
      this.treeScene.animate(this.time, this.settings.lightAnimation, 1);
    }
    if (this.extraClouds) this.extraClouds.material.uniforms.time.value = this.time;
    this.reference?.animate(this.time, live);
    this.overlay?.animate(this.time, live);
    this.updateShelter();
    if (this.fallingSnowEnabled()) this.updateSnowMotion(dt);
    this.rain?.update(this.time, dt, this.wind);
    this.updateStorm();
    snowSparkleUniforms.snowTime.value = this.time % 3600;
    // Accumulation de la neige : recalculée au plus une fois par seconde (même schéma que les bougies).
    if (this.time - (this.snowDepthAt ?? -Infinity) >= 1 || this.time < (this.snowDepthAt ?? 0)) {
      this.snowDepthAt = this.time;
      this.updateSnowAccumulation();
    }
  }
  // Accumulateurs de la loi de chute (voir snowPosition) : aucun tampon n'est renvoyé.
  // Épaisseur de neige au sol et sur les surfaces horizontales (uniforms partagés, src/snow-accumulation.js).
  // Le précalcul garde le manteau complet : pas d'accumulation dans les boucles livrées.
  updateSnowAccumulation() {
    const settings = this.settings;
    setSnowDepth(this.time, this.baking ? 'off' : settings.snowAccumulation, settings.snowDepthMax, settings.snowDepthDebug, settings.snowPermanent);
    snowDepthUniforms.snowEdges.value = settings.snowEdges;
    // Les flocons se posent sur le sol relevé (carte des hauteurs inchangée, décalage uniforme).
    const outdoors = this.sceneKind === 'forest' || this.sceneKind === 'night';
    this.snow.material.uniforms.fieldRise.value = outdoors ? snowRise(snowDepthUniforms.snowThickness.value) : 0;
    this.forest?.followSnow(snowRise(snowDepthUniforms.snowThickness.value));
  }
  // Pièce déclarée par un élément (shelterWidth…) : la neige tombe dehors, pas dedans ; sur le studio
  // vide, le dehors vu par les baies devient un ciel de crépuscule avec une brume légère.
  updateShelter() {
    const uniforms = this.snow?.material.uniforms;
    if (!uniforms) return;
    const min = uniforms.shelterMin.value.set(1, 1, 1), max = uniforms.shelterMax.value.set(-1, -1, -1);
    let inside = false;
    const shelter = this.sceneWeather()?.shelter;
    if (shelter) {
      min.set(shelter.minX, shelter.minY, shelter.minZ); max.set(shelter.maxX, shelter.maxY, shelter.maxZ);
      inside = true;
    }
    for (const { spec } of shelter ? [] : this.overlay?.items?.values() ?? []) {
      const { shelterWidth: width = 0, shelterHeight: height = 0, shelterDepth: depth = 0 } = spec.params ?? {};
      if (!width || !height || !depth || spec.hidden) continue;
      const [x, y, z] = spec.position;
      min.set(x - width / 2, y - 1, z - depth / 2); max.set(x + width / 2, y + height, z + depth / 2);
      inside = true;
      break;
    }
    if (!this.studio || !this.scene.fog?.isFogExp2 || !this.scene.background?.isColor) return;
    this.scene.background.set(inside ? 0x34496e : 0x0a1421);
    // Avec un horizon posé, le sol lointain se fond dans sa brume : en bleu nuit il dessinait une « mer » sombre.
    const haze = this.scene.userData.horizonHaze;
    this.scene.fog.color.copy(haze ?? this.scene.background);
    if (haze) this.scene.fog.color.multiplyScalar(.6);
    this.scene.fog.density = this.settings.fog === false ? 0 : inside ? .018 : haze ? .017 : .045;
  }
  updateSnowMotion(dt) {
    const uniforms = this.snow.material.uniforms, settings = this.settings;
    const fallRate = (this.weatherNow ?? settings).snowSpeed * flakeLook(settings).fallSpeed;
    this.snowState.fall += dt * fallRate;
    // this.wind n'existe pas encore au premier appel (apply) : un NaN resterait dans le cumul.
    // 0,9 m/s à pleine force : la neige file en biais dans la tempête (à .3, elle tombait presque droit).
    const drift = (this.wind || 0) * .9 * flakeLook(settings).drift;
    this.snowState.drift += dt * drift;
    // Toutes les dix minutes environ, les cumuls passent dans les positions (un seul envoi au GPU, aucun saut).
    if (this.snowState.fall > 512 || Math.abs(this.snowState.drift) > 512) {
      rebaseSnow({ positions: this.snowPositions, speeds: this.snowSpeeds }, this.snowVolume(), this.snowState);
      this.snowGeometry.attributes.position.needsUpdate = true;
    }
    uniforms.fall.value = this.snowState.fall;
    uniforms.drift.value = this.snowState.drift;
    uniforms.time.value = snowClock(this.time);
    uniforms.fallRate.value = fallRate;
    uniforms.driftRate.value = drift;
    // Obturateur à 180° en temps réel ; le précalcul fait son propre flou de bougé.
    uniforms.shutter.value = this.baking ? 0 : Math.min(dt, 1 / 20) * .5;
  }
  animateFireplace(dt) {
    // Une rafale sur le toit augmente le tirage : le feu ronfle un peu plus fort, et la pièce
    // abritée ne laisse passer qu'une partie du vent jusqu'aux flammes.
    const gust = Math.max(0, Math.abs(this.wind) - Math.abs(this.settings.wind));
    this.combustion = firePulse(this.time) * (1 + .12 * Math.min(1, gust));
    const draught = this.wind * .5;
    this.fireMaterial.uniforms.wind.value = draught;
    this.fireMaterial.uniforms.time.value = this.time;
    // Précalcul : feu périodique de la durée de la boucle (raccord sans flammes dédoublées).
    this.fireMaterial.uniforms.loopPeriod.value = this.baking ? this.bakeLoopSeconds || 0 : 0;
    this.fireMaterial.uniforms.strength.value = this.settings.fireStrength * this.combustion;
    if (this.fireSimulation) {
      this.fireSimulation.step(dt, this.time, this.settings.fireStrength * this.combustion, draught, !this.baking, !!this.lite);
      this.fireMaterial.uniforms.fluid.value = this.fireSimulation.texture;
    }
    this.embers?.update(dt, this.settings.fireStrength * this.combustion, draught);
    this.updateFireLighting();
    updateEmberGlow(this.emberMaterial, this.time);
    updateEmberGlow(this.burningLogs?.glow, this.time);
    if (this.settings.lights) this.fireplace.animateDecorations(this.time, this.settings.lightAnimation, 1);
    this.fireplace?.cocoa?.userData.setSteam?.(this.baking ? 1 : cocoaSteamStrength(this.settings.cocoaSteam));
    if (this.settings.candles) {
      this.roomDetails.candleFlames.forEach((flame, i) => {
        const flicker = .9 + .06*Math.sin(this.time*(7.3+i*1.37)+i*2) + .04*Math.sin(this.time*(17.1+i*2.3));
        flame.scale.set(.92+.08*flicker, flicker, .92+.08*flicker);
        flame.rotation.z = .04*Math.sin(this.time*(2.1+i*.4)) + this.settings.wind*.08;
        this.roomDetails.candleLights[i].intensity = .18*flicker; // même base que fireplace-scene.js
      });
      // Consommation : recalculée au plus une fois par seconde, pas à chaque image.
      const nowMs = performance.now();
      if (nowMs - (this.candleBurnAt ?? -Infinity) >= 1000) {
        this.candleBurnAt = nowMs;
        this.roomDetails.setCandleBurn?.(this.settings.candleBurn && !this.baking ? candleBurnFraction(new Date()) : 1);
      }
    }
  }
  // Image fixe (pause, économie, mouvement réduit) : dessinée même si la fenêtre se croit masquée
  // (fond d'écran sous les icônes, écran verrouillé) ; redessinée à l'arrivée des textures (onLoad),
  // des modèles et à la fin du préchauffage des shaders.
  // Clic sur une fenêtre ou des volets : ouvrir ou fermer (l'éditeur a ses propres clics). Une boucle
  // précalculée n'étant qu'une image, le rendu repasse en direct tant que quelque chose est ouvert.
  listenOpenings(canvas) {
    this.openings = new AbortController();
    this.opened = new Set();
    const { signal } = this.openings;
    let pressed = null;
    canvas.addEventListener('pointerdown', event => { pressed = event.button === 0 ? [event.clientX, event.clientY] : null; }, { signal });
    canvas.addEventListener('pointerup', event => {
      if (!pressed || this.editing || this.baking || Math.hypot(event.clientX - pressed[0], event.clientY - pressed[1]) > 5) return;
      const box = canvas.getBoundingClientRect(), raycaster = new THREE.Raycaster();
      this.scene.updateMatrixWorld(); this.camera.updateMatrixWorld();
      raycaster.setFromCamera(new THREE.Vector2((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2), this.camera);
      const moved = toggleAt(raycaster, this.scene, { onFrame: () => { this.renderer.shadowMap.needsUpdate = true; if (!this.running) this.renderStill(); } });
      if (!moved) return;
      if (moved.isOpen) this.opened.add(moved); else this.opened.delete(moved);
      if (this.opened.size) this.holdLoop();
      // La boucle revient une fois la fenêtre refermée (le temps de son mouvement).
      else if (this.photo.reason === 'open') setTimeout(() => {
        if (this.disposed || this.opened.size || this.photo.reason !== 'open') return;
        this.stopPhoto(); this.updatePhotographic(this.requested); this.reportStats();
      }, 1000);
    }, { signal });
  }
  holdLoop() {
    if (this.photo.state !== 'ready' && this.photo.state !== 'loading') return;
    this.stopPhoto();
    Object.assign(this.photo, { state: 'unavailable', reason: 'open' });
    this.resize(true); this.reportStats(); this.schedule();
  }

  renderStill() {
    if (this.disposed || this.running || this.baking || this.warming) return;
    try { this.render(); } catch (error) { console.error(error); }
  }
  // Rafale d'arrivées (des dizaines de textures à l'ouverture) : une seule image pour toutes, au lieu
  // d'un rendu complet par fichier. Minuterie et non requestAnimationFrame : une fenêtre masquée la reçoit aussi.
  renderStillSoon() {
    if (this.running || this.stillTimer) return;
    this.stillTimer = setTimeout(() => { this.stillTimer = null; this.renderStill(); }, 60);
  }
  setRunning(value) {
    const wasRunning = this.running;
    this.running = value; this.pacer.reset(); this.sampleStart = 0; this.sampleFrames = 0;
    if (!value) {
      this.cancelScheduled();
      this.renderStill();
    }
    this.syncPhotoPlayback();
    this.schedule();
  }
  // La boucle ne joue que si le moteur tourne et que la page est visible.
  syncPhotoPlayback() {
    const player = this.photo.state === 'ready' ? this.photo.player : null;
    if (!player) return;
    if (this.running && this.visible) player.play(); else player.pause();
  }
  stop() { this.setRunning(false); }
  disposeScene() {
    this.photoLive.dispose(); this.floorReflection.detach(); this.floorKey = null;
    this.extraClouds = null; // géométrie et matériau libérés avec la scène
    this.setWet(0); // les matériaux partagés d’une scène à l’autre repartent secs
    this.rain = null; this.bolt = null;
    this.weatherNow = null;
    this.work?.clear();
    // Textures relevées avant de retirer les éléments ajoutés : après coup, ils ne sont plus dans la
    // scène et leurs textures (reliefs du décor…) restaient sur la carte graphique à chaque visite.
    const textures = new Set();
    const collect = value => { if (value?.isTexture) textures.add(value); };
    this.scene.traverse(object => {
      for (const material of [object.material].flat()) {
        if (!material) continue;
        for (const key in material) collect(material[key]);
        if (material.uniforms) for (const key in material.uniforms) collect(material.uniforms[key]?.value);
      }
    });
    this.opened?.clear();
    this.overlay?.dispose(); this.overlay = null; this.studio = null;
    this.cabin?.dispose(); this.cabin = null;
    this.forest?.dispose?.();
    this.fireplace?.dispose?.();
    this.treeScene?.dispose?.();
    this.reference?.dispose(); this.reference = null;
    this.embers?.dispose(); this.embers = null;
    this.retire(this.fireSimulation); this.fireSimulation = null;
    this.retire(this.snow?.material.uniforms.field.value);
    this.retire(this.snowPlaceholder); this.snowPlaceholder = null;
    const geometries = new Set(), materials = new Set();
    this.scene.traverse(obj => {
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material) (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(m => materials.add(m));
      if (obj.isInstancedMesh) obj.dispose();
      if (obj.isLight && obj.shadow) obj.shadow.dispose();
    });
    // Textures portées par les matériaux (maps, uniforms de ShaderMaterial) : celles créées hors de la
    // bibliothèque de textures n'étaient jamais libérées, la mémoire graphique montait à chaque changement
    // de scène (rotation automatique du mode télé). dispose() est sans danger sur une texture partagée :
    // elle est simplement renvoyée au GPU à sa prochaine utilisation.
    materials.forEach(material => {
      for (const key in material) collect(material[key]);
      if (material.uniforms) for (const key in material.uniforms) collect(material.uniforms[key]?.value);
    });
    collect(this.scene.background);
    geometries.forEach(g => g.dispose()); materials.forEach(m => this.retire(m));
    textures.forEach(texture => { if (texture !== this.envTarget?.texture && texture !== this.shelter?.texture) this.retire(texture); });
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
  updatePhotographic(settings) {
    if (settings.renderMode !== 'photographic' || this.photoDisabled) { this.stopPhoto(); return; }
    // Une fenêtre ouverte à la main : la boucle, fenêtres fermées, attend.
    if (this.opened?.size) { this.holdLoop(); return; }
    // Prénoms et photo du cadre sont dessinés par-dessus la boucle : ils ne la changent pas.
    const key = visualKey(withoutOverlay(settings));
    if (this.photo.key === key && this.photo.state !== 'error') return;
    this.stopPhoto();
    const token = ++this.photo.token;
    Object.assign(this.photo, { state: 'loading', key, progress: 0, source: null, error: null, loadStart: null, eta: null, reason: null });
    this.loadPhotographic(token, withoutOverlay(settings)).catch(error => {
      if (token !== this.photo.token) return;
      Object.assign(this.photo, { state: 'error', error: String(error?.message || error) });
      this.reportStats();
      this.schedule();
      if (!this.running) this.renderStill();
    });
  }
  // Diffuse la boucle livrée (identique aux réglages, sinon la plus proche de la scène).
  // Sans boucle livrée (développement sans précalcul), la scène reste en temps réel.
  async loadPhotographic(token, settings) {
    const current = () => token === this.photo.token && !this.disposed;
    const source = await findShipped(settings);
    if (!current()) return;
    // Une boucle précalculée ne peut pas montrer ce que l'utilisateur a personnalisé (prénom sur un cadeau,
    // photo du cadre, éléments ajoutés…) : sans boucle identique aux réglages, le rendu passe en temps réel,
    // où tout s'affiche, plutôt que de diffuser une image qui l'ignore en silence.
    if (source && !source.exact) {
      Object.assign(this.photo, { state: 'unavailable', source: null, reason: 'custom' });
      this.reportStats();
      this.schedule();
      return;
    }
    if (!source) {
      Object.assign(this.photo, { state: 'unavailable', source: null, reason: 'none' });
      this.reportStats();
      this.schedule();
      return;
    }
    const player = new PhotoPlayer(source, {
      onFrame: () => { if (this.photo.player === player && this.visible) this.render(); },
      onProgress: (progress, received, total) => {
        if (!current()) return;
        const now = performance.now();
        this.photo.loadStart ??= now;
        const elapsed = (now - this.photo.loadStart) / 1000;
        Object.assign(this.photo, { progress, eta: progress > .03 && progress < 1 ? Math.max(1, Math.round(elapsed * (1 - progress) / progress)) : null });
        this.reportStats();
      }
    });
    // Gardé pendant le chargement : une annulation libère le lecteur et arrête son téléchargement.
    this.photo.loading = player;
    try { await player.ready(); }
    catch (error) { player.dispose(); if (!current()) return; markBroken(source); throw error; }
    finally { if (this.photo.loading === player) this.photo.loading = null; }
    if (!current()) { player.dispose(); return; }
    this.cancelScheduled();
    Object.assign(this.photo, { state: 'ready', player, source: source.source, exact: source.exact, variant: source.variant, progress: 1 });
    this.reportStats();
    this.render();
    this.syncPhotoPlayback();
    this.releaseHiddenScene();
  }
  // Boucle affichée sans élément personnalisé par-dessus : la scène 3D quitte la mémoire vidéo.
  releaseHiddenScene() {
    if (this.editing || this.baking || hasOverlay(this.settings)) return;
    releaseSceneGpu(this.scene);
    this.post.setSize(1, 1, 1);
    this.gpuReleased = true;
  }
  // Annulation demandée par l'utilisateur pendant le chargement d'une boucle : rendu temps réel, sans relancer le chargement.
  cancelPhotoLoad() {
    if (this.photo.state !== 'loading') return;
    this.photo.token++;
    this.photo.loading?.dispose(); this.photo.loading = null;
    this.photo.player?.dispose();
    Object.assign(this.photo, { state: 'unavailable', source: null, player: null, reason: 'cancelled', progress: 0, eta: null });
    this.reportStats(); this.schedule();
    if (!this.running) this.renderStill();
  }
  stopPhoto() {
    const wasReady = this.photo.state === 'ready';
    this.photo.token++;
    this.photo.loading?.dispose(); this.photo.loading = null;
    this.photo.player?.dispose();
    Object.assign(this.photo, { state: 'off', key: null, progress: 0, source: null, player: null, error: null, exact: true, variant: null });
    if (wasReady) this.schedule();
  }
  // Garde-fou WebKit/Metal : part de pixels « vert » (r et b très inférieurs à g) dans le bas de l'image,
  // signature des blocs non initialisés (cibles de rendu) ou d'une image vidéo mal décodée (YUV nul = vert),
  // vues sur certains Mac. Aucune scène n'en produit. Renvoie la fraction (0 à 1) sur un échantillon
  // des 12 % du bas ; en lecture d'une boucle précalculée, c'est l'image de la vidéo qui est contrôlée.
  corruptedFraction() {
    if (this.disposed || this.baking) return 0;
    const renderer = this.renderer, gl = renderer.getContext();
    const width = gl.drawingBufferWidth, height = Math.max(1, Math.floor(gl.drawingBufferHeight * .12));
    if (this.photo.state === 'ready') this.drawPhoto(renderer, gl.drawingBufferWidth, gl.drawingBufferHeight);
    else this.renderFrame();
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let bad = 0, total = 0;
    for (let i = 0; i < pixels.length; i += 4 * 7) {
      total++;
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      if (g > 60 && r < g * .45 && b < g * .4) bad++;
    }
    return total ? bad / total : 0;
  }
  // Réparation en paliers d'une image corrompue (bande verte en bas). Boucle précalculée : 0 reprise de la
  // vidéo à son début (image clé), 1 lecture depuis la mémoire au lieu du protocole « asset », 2 retour au
  // temps réel pour la session (la vidéo n'est plus dans le chemin). Temps réel : cibles de rendu recréées.
  async repairTargets(step = 0) {
    if (this.disposed || this.baking) return;
    if (this.photo.state === 'ready') {
      if (step === 0) this.photo.player.resync();
      else if (step === 1) await this.photo.player.useBlob();
      else { this.photoDisabled = true; this.stopPhoto(); this.renderStill(); }
      return;
    }
    this.post.disposePasses();
    this.applyPost();
    this.resize(true);
    this.renderer.shadowMap.needsUpdate = true;
    if (!this.running) this.renderStill();
  }
  // Image fixe (fond d'écran du système, écran verrouillé) : rendue à la taille actuelle du canevas,
  // sans redimensionner le rendu, puis lue aussitôt dans le tampon (readPixels, comme le précalcul :
  // toDataURL renvoie du noir dans WKWebView sans preserveDrawingBuffer). Une image presque noire
  // (scène pas encore prête) est refusée : null.
  async captureStill(quality = .92) {
    if (this.disposed || this.baking) return null;
    await this.textures?.ready?.();
    if (this.disposed || this.baking || this.warming) return null;
    const renderer = this.renderer, gl = renderer.getContext();
    const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
    if (this.photo.state === 'ready') this.drawPhoto(renderer, width, height);
    else this.renderFrame();
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let sum = 0, count = 0;
    for (let i = 0; i < pixels.length; i += 4 * 211) { sum += pixels[i] + pixels[i + 1] + pixels[i + 2]; count += 3; }
    if (sum / count < 4) return null;
    // Lignes retournées (WebGL part du bas) par le processeur graphique du canevas 2D plutôt que par une
    // boucle JavaScript (sur un écran 4K : 8 millions de pixels, un à-coup visible du fond animé), sur fond noir
    // qui rend l'image opaque. OffscreenCanvas absent avant Safari 16.4 : canevas ordinaire, encodé par toBlob.
    const make = () => typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
    const raw = make();
    raw.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), width, height), 0, 0);
    const canvas = make(), flip = canvas.getContext('2d');
    flip.fillStyle = '#000'; flip.fillRect(0, 0, width, height);
    flip.translate(0, height); flip.scale(1, -1); flip.drawImage(raw, 0, 0);
    const blob = canvas.convertToBlob ? await canvas.convertToBlob({ type: 'image/jpeg', quality })
      : await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!this.running) this.renderStill();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }
  // Le précalcul rend à sa propre définition, sans toucher à la taille affichée du canevas.
  beginBake(width, height, loopSeconds = 0) {
    this.baking = true;
    this.bakeLoopSeconds = loopSeconds;
    this.bakeId = (this.bakeId || 0) + 1;
    // La définition affichée devra être rétablie à la fin du précalcul.
    this.renderRatio = null;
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
    if (this.disposed) return;
    // La lumière photo du temps réel reprend : son étalonnage et son ombre avec elle.
    this.applyPost();
    this.renderer.shadowMap.needsUpdate = true;
    this.resize(true);
  }
  dispose() {
    this.disposed = true;
    this.openings?.abort();
    clearTimeout(this.warmTimer); clearTimeout(this.reduceTimer);
    clearTimeout(this.stillTimer);
    this.rig.dispose(); this.photoLive.dispose();
    this.stopPhoto();
    this.running = false; this.cancelScheduled(); clearTimeout(this.stillTimer); this.resizeObserver?.disconnect();
    if (this.onVisibility) document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.onContextLost) this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    if (this.onContextRestored) this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.disposeScene(); this.releaseRetained(); this.envTarget?.dispose(); this.envTarget = null; this.envMood = null;
    this.shelter?.dispose(); this.shelter = null;
    this.post.dispose(); releasePmrem(this.renderer); this.renderer.dispose();
  }
}
