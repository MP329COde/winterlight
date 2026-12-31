import { TREE_MODELS } from './tree-models.js';
import { decorModels } from './decor-models.js';
import { COMPONENT_FAMILIES, isComponentFamily, validateParam } from './component-models.js';
import { SCENES } from './scene-registry.js';
import { sanitizeLightRig } from './light-rig.js';
import { sanitizeSceneCustom } from './scene-custom.js';
import { GARLAND_CHOICES, GARLAND_DEFAULTS, GARLAND_RANGES } from './garland-style.js';
import { TREE_PRESET_IDS, cleanDesign } from './tree-design.js';
import { cleanProgram } from './blink-program.js';
import { BASE_WINDOW_CHOICES, BASE_WINDOW_DEFAULTS } from './window-catalog.js';
import { EFFECT_DEFAULTS, EFFECT_RANGES } from './render-effects.js';
import { WEATHER_CHOICES, WEATHER_DEFAULTS, WEATHER_FLAGS, WEATHER_RANGES, sanitizeProgram } from './weather.js';

export const LANGUAGES = ['fr', 'en', 'es', 'de', 'it', 'pt', 'zh', 'ja'];
// Scènes procédurales, puis fonds décrits dans content/scenes/ (liste vivante : l'éditeur peut en ajouter).
export { SCENES };
export const interiorModels = TREE_MODELS.filter(model => model.interior);

// Chaque profil règle aussi la chaîne de rendu photoréaliste : post-traitement,
// occlusion ambiante, anticrénelage et résolution des ombres.
// maxPixels : plafond de pixels rendus (en mégapixels) qui borne la mémoire
// GPU des cibles de post-traitement, quelle que soit la définition de l'écran.
export const profiles = {
  minimal: { fps: 10, scale: 0.35, maxPixels: .5, particles: 0, shadows: false, fireQuality: 'low', treeQuality: 'low',
    dof: false, bloom: false, ao: false, antialias: 'off', shadowQuality: 'low', textureQuality: 'low' },
  economy: { fps: 15, scale: 0.5, maxPixels: .9, particles: 40, shadows: false, fireQuality: 'low', treeQuality: 'low',
    dof: false, bloom: false, ao: false, antialias: 'off', shadowQuality: 'low', textureQuality: 'low' },
  // Télé (navigateur d'un téléviseur, dont le processeur et le GPU sont ceux d'un petit boîtier) : 30 i/s
  // réguliers, définition modeste (la télé agrandit l'image), adaptation automatique active qui baisse
  // la définition puis la cadence (30 → 20 → 15 i/s) plutôt que de saccader.
  tv: { fps: 30, scale: .7, maxPixels: 1.1, particles: 80, shadows: false, fireQuality: 'low', treeQuality: 'low',
    dof: false, bloom: false, ao: false, antialias: 'off', shadowQuality: 'low', textureQuality: 'low', automatic: true },
  // Équilibré et Élevé rendent à la définition native d'un écran Retina courant (≈ 5 Mpx) :
  // une image agrandie paraît floue ou pixelisée. SMAA, plus net que FXAA, pour les bords.
  // 60 i/s : à 30 i/s, la neige qui tombe paraît saccadée ; l'adaptation automatique allège
  // la définition et les particules si la machine ne suit pas.
  balanced: { fps: 60, scale: 1, maxPixels: 5.3, particles: 120, shadows: true, fireQuality: 'medium', treeQuality: 'medium',
    dof: false, bloom: true, ao: false, antialias: 'smaa', shadowQuality: 'medium', textureQuality: 'medium' },
  high: { fps: 60, scale: 1, maxPixels: 6.5, particles: 240, shadows: true, fireQuality: 'high', treeQuality: 'high',
    bloom: true, ao: true, antialias: 'smaa', shadowQuality: 'medium', textureQuality: 'high' },
  ultra: { fps: 120, scale: 1.25, maxPixels: 8.3, particles: 400, shadows: true, fireQuality: 'high', treeQuality: 'high',
    bloom: true, ao: true, antialias: 'msaa', shadowQuality: 'high', textureQuality: 'high' }
};

// Sapins et décors ajoutés après le démarrage (bibliothèque, atelier) : les choix autorisés suivent.
export function refreshModelChoices() {
  interiorModels.splice(0, interiorModels.length, ...TREE_MODELS.filter(model => model.interior));
  for (const [family, spec] of Object.entries(decorModels)) schema[family].values.splice(0, Infinity, ...Object.keys(spec.choices));
  schema.treeModel.values.splice(0, Infinity, 'none', ...interiorModels.map(model => model.id));
}

// Ambiances d'étalonnage prêtes à l'emploi ; toute retouche manuelle bascule en « custom ».
export const looks = {
  natural: { toneMapping: 'agx', exposure: 1.34, saturation: 1, contrast: 1.07, colorTemperature: 0, vignette: .24, grain: .07, chromaticAberration: .06, bloomStrength: .42, vibrance: 0, gradeShadows: 0, gradeHighlights: 0 },
  cinematic: { toneMapping: 'aces', exposure: 1.05, saturation: .92, contrast: 1.12, colorTemperature: .08, vignette: .45, grain: .18, chromaticAberration: .25, bloomStrength: .7, vibrance: .1, gradeShadows: -.35, gradeHighlights: .3 },
  cozy: { toneMapping: 'agx', exposure: 1.15, saturation: 1.08, contrast: 1.04, colorTemperature: .35, vignette: .35, grain: .1, chromaticAberration: 0, bloomStrength: .8, vibrance: .1, gradeShadows: .1, gradeHighlights: .2 },
  frost: { toneMapping: 'neutral', exposure: .95, saturation: .85, contrast: 1.06, colorTemperature: -.35, vignette: .3, grain: .06, chromaticAberration: 0, bloomStrength: .5, vibrance: 0, gradeShadows: -.25, gradeHighlights: -.1 },
  vintage: { toneMapping: 'filmic', exposure: 1.05, saturation: .78, contrast: .92, colorTemperature: .25, vignette: .6, grain: .4, chromaticAberration: .35, bloomStrength: .6, vibrance: -.15, gradeShadows: .2, gradeHighlights: .25 }
};

const bool = { type: 'bool' };
const range = (min, max, round = false) => ({ type: 'number', min, max, round });
const choice = (...values) => ({ type: 'enum', values });

const schema = {
  // Météo personnalisée (src/weather.js) : couche permanente, répartition, nuages, boucle.
  ...Object.fromEntries(Object.entries(WEATHER_RANGES).map(([key, rule]) => [key, range(rule.min, rule.max)])),
  ...Object.fromEntries(Object.keys(WEATHER_FLAGS).map(key => [key, bool])),
  ...Object.fromEntries(Object.entries(WEATHER_CHOICES).map(([key, values]) => [key, choice(...values)])),
  // Effets de rendu approfondis (src/render-effects.js).
  ...Object.fromEntries(Object.entries(EFFECT_RANGES).map(([key, [min, max]]) => [key, range(min, max)])),
  // Guirlandes personnalisées depuis l'application (src/garland-style.js).
  ...Object.fromEntries(Object.entries(GARLAND_CHOICES).map(([key, values]) => [key, choice(...values)])),
  ...Object.fromEntries(Object.entries(GARLAND_RANGES).map(([key, [min, max]]) => [key, range(min, max)])),
  ...Object.fromEntries(Object.entries(decorModels).map(([key, spec]) => [key, choice(...Object.keys(spec.choices))])),
  scene: { type: 'enum', values: SCENES },
  photoIndex: range(0, 15, true),
  profile: choice('minimal', 'economy', 'tv', 'balanced', 'high', 'ultra', 'custom'),
  fps: range(5, 144, true),
  scale: range(0.25, 1.5),
  maxPixels: range(.3, 8.3),
  // Répartition du fond sur plusieurs écrans : copie identique, scène panoramique étendue, ou une scène par écran.
  wallpaperLayout: choice('duplicate', 'span', 'perScreen'),
  gpuPreference: choice('default', 'low-power', 'high-performance'),
  particles: range(0, 400, true),
  shadows: bool, snow: bool, fire: bool, smoke: bool, embers: bool, candles: bool, lights: bool,
  // Lampes d'appoint : lampadaire du sapin, applique de la cheminée et lampe du chalet (interrupteur propre).
  lamps: bool,
  aurora: bool, stars: bool, clouds: bool, fog: bool,
  fogDensity: range(0, .08),
  treeModel: choice('none', ...interiorModels.map(model => model.id)), landscapeTrees: bool, footprints: bool,
  treeMotion: bool, treeOrnaments: bool, treeSnow: bool, treeGifts: bool, treeLights: bool,
  fireStrength: range(0, 2), smokeStrength: range(0, 2), wind: range(-1, 1), snowSpeed: range(0, 2),
  cameraAngle: range(-20, 20), cabinLight: range(0, 2),
  audioMaster: range(0, 1), audioFire: range(0, 1), audioWind: range(0, 1), audioForest: range(0, 1), audioWater: range(0, 1),
  fireQuality: choice('low', 'medium', 'high'), treeQuality: choice('low', 'medium', 'high'),
  automatic: bool, wallpaperPaused: bool,
  // Adaptation à la machine (src/machine-plan.js) : ce qui est privilégié, et ce que l'adaptation peut réduire.
  priority: choice('quality', 'balanced', 'quiet', 'battery'),
  adaptAo: bool, adaptScale: bool, adaptSnow: bool, adaptFps: bool, adaptMinScale: range(.35, 1),
  // Recherche quotidienne des mises à jour (application de bureau).
  autoUpdate: bool,
  // Rotation automatique des fonds parmi les favoris (src/rotation.js).
  rotation: choice('off', 'hourly', 'daily'),
  // Économiseur d'écran et mode présentation (src/ambient-view.js).
  ambientDrift: bool, ambientClock: bool,
  theme: choice('midnight', 'snowlight', 'system'),
  language: choice('auto', ...LANGUAGES),
  onboarded: bool,
  // Bureau, multi-écran et économie d'énergie
  wallpaperEnabled: bool,
  // Image fixe de la scène comme fond du système (écran verrouillé, démarrage, veille).
  stillWallpaper: bool,
  wallpaperFps: range(5, 144, true),
  wallpaperScale: range(.25, 1.5),
  batteryMode: choice('economy', 'pause', 'ignore'),
  pauseOnFullscreen: bool,
  pauseOnHeat: bool,
  gpuTempLimit: range(55, 100, true),
  cpuTempLimit: range(55, 105, true),
  pauseOnLoad: bool,
  cpuLoadLimit: range(40, 100, true),
  memoryLimit: range(256, 4096, true),
  screensaverMinutes: range(0, 240, true),
  // Rendu photoréaliste ; « photographic » : caméra fixe, images précalculées puis diffusées.
  renderMode: choice('photographic', 'realtime'),
  bakeQuality: choice('draft', 'standard', 'final'),
  look: choice('natural', 'cinematic', 'cozy', 'frost', 'vintage', 'custom'),
  toneMapping: choice('agx', 'aces', 'neutral', 'filmic'),
  exposure: range(.3, 2.5),
  bloom: bool, bloomStrength: range(0, 2),
  ao: bool,
  windowsOpen: bool,
  ...Object.fromEntries(Object.entries(BASE_WINDOW_CHOICES).map(([key, values]) => [key, choice(...values)])),
  dof: bool, dofAperture: range(0, 1), giftTagStyle: choice('classic', 'kraft', 'white', 'red', 'slate'),
  antialias: choice('off', 'fxaa', 'smaa', 'msaa'),
  shadowQuality: choice('low', 'medium', 'high'),
  textureQuality: choice('low', 'medium', 'high'),
  envIntensity: range(0, 2),
  // Étalonnage
  saturation: range(0, 2), contrast: range(.5, 1.5), colorTemperature: range(-1, 1),
  vignette: range(0, 1), grain: range(0, 1), chromaticAberration: range(0, 1),
  // Ambiance des scènes
  lightColor: choice('warm', 'gold', 'cold', 'multicolor', 'candy', 'forest', 'ice', 'sunset', 'heritage', 'custom'),
  lightAnimation: choice('steady', 'twinkle', 'breathe', 'chase', 'program'),
  treeDecor: choice('model', 'origin', ...TREE_PRESET_IDS),
  ornamentPalette: choice('classic', 'nordic', 'royal', 'emerald', 'rose'),
  skyMood: choice('night', 'dawn', 'day', 'blueHour', 'dusk'),
  // Confort et effets facultatifs : tous désactivés par défaut, sauf l'aperçu épinglé.
  pinPreview: bool, dayCycle: bool, sceneFade: bool,
  soundSource: choice('synthetic', 'recorded'), musicTrack: choice('silentNight', 'jingleBells', 'carol'),
  audioMusic: range(0, 1), audioClock: range(0, 1),
  momentSleigh: bool, momentDeer: bool, momentStar: bool, momentFrequency: choice('rare', 'sometimes', 'often'),
  globalShortcuts: bool,
  cocoaSteam: choice('realistic', 'always', 'off'),
  candleBurn: bool,
  framePhotoZoom: range(1, 4), framePhotoX: range(-1, 1), framePhotoY: range(-1, 1),
  roomLight: range(0, 2), roomLightTint: range(-1, 1),
  updateFrequency: choice('launch', 'daily', 'twice', 'hourly', 'never'), updateAutoInstall: bool, updateChannel: choice('stable', 'beta'),
  screensaverClock: bool, screensaverScene: choice('current', 'favorites', 'random'), screensaverDrift: bool,
  uiMode: choice('simple', 'advanced'),
  moonLight: range(0, 2),
  // Animaux (src/life-pets.js) : intérieur près de la cheminée, rebord de fenêtre, renard dehors.
  pet: choice('cat', 'dog', 'rabbit', 'none'), windowBird: choice('none', 'owl', 'robin'), wildlife: bool,
  snowSize: range(.5, 2),
  // Accumulation de la neige au sol et sur les surfaces horizontales (src/snow-accumulation.js).
  snowAccumulation: choice('off', 'slow', 'normal', 'fast', 'thaw'),
  snowDepthMax: range(.5, 2),
  snowStyle: choice('fine', 'fluffy', 'blizzard'),
  // Réglage caché (non exposé dans l'interface) : fixe la progression 0..1 pour les captures ; -1 = désactivé.
  snowDepthDebug: range(-1, 1),
  fireColor: range(-1, 1)
};

export const defaults = {
  ...Object.fromEntries(Object.entries(decorModels).map(([key, spec]) => [key, Object.keys(spec.choices)[0]])),
  version: 1, profile: 'balanced', scene: 'fireplace', photoIndex: 0, favorites: [], ...profiles.balanced,
  snow: true, fire: true, smoke: true, smokeStrength: 1, embers: true, candles: true, lights: true, lamps: true, aurora: true, stars: true, clouds: true, fog: true, fogDensity: .025, treeMotion: true, treeOrnaments: true, treeSnow: true, treeGifts: true, treeLights: true, fireStrength: 1, wind: 0,
  snowSpeed: 1, cameraAngle: 0, cabinLight: 1, audioMaster: .5, audioFire: .5, audioWind: .5, audioForest: .5, audioWater: .5,
  automatic: false, priority: 'balanced', adaptAo: true, adaptScale: true, adaptSnow: true, adaptFps: true, adaptMinScale: .35, wallpaperPaused: false, autoUpdate: true, rotation: 'off', ambientDrift: true, ambientClock: true, giftName: '', framePhoto: '', theme: 'midnight', language: 'auto', onboarded: false,
  wallpaperEnabled: false, stillWallpaper: true, wallpaperMonitors: [], wallpaperScenes: {}, wallpaperLayout: 'duplicate', wallpaperFps: 30, wallpaperScale: 1, gpuPreference: 'default',
  batteryMode: 'economy', pauseOnFullscreen: true, pauseOnHeat: true, gpuTempLimit: 85, cpuTempLimit: 90,
  pauseOnLoad: false, cpuLoadLimit: 90, memoryLimit: 1024, screensaverMinutes: 0,
  treeModel: 'nordmann', landscapeTrees: true, footprints: true,
  renderMode: 'photographic', bakeQuality: 'standard',
  look: 'natural', ...looks.natural,
  dof: true, dofAperture: .08, giftTagStyle: 'classic', envIntensity: 1,
  lightColor: 'warm', lightCustomColors: '#ff3b30,#ffffff,#34c759', lightAnimation: 'twinkle', ornamentPalette: 'classic', skyMood: 'night', cocoaSteam: 'realistic', candleBurn: false, framePhotoZoom: 1, framePhotoX: 0, framePhotoY: 0, uiMode: 'simple', roomLight: 1, roomLightTint: 0, updateFrequency: 'daily', updateAutoInstall: false, updateChannel: 'stable', screensaverClock: true, screensaverScene: 'current', screensaverDrift: true,
  moonLight: 1, snowSize: 1, snowAccumulation: 'off', snowDepthMax: 1, snowStyle: 'fluffy', snowDepthDebug: -1, fireColor: 0, pet: 'cat', windowBird: 'none', wildlife: false,
  pinPreview: true, dayCycle: false, sceneFade: false,
  soundSource: 'synthetic', musicTrack: 'silentNight', audioMusic: .4, audioClock: .4,
  momentSleigh: false, momentDeer: false, momentStar: false, momentFrequency: 'rare',
  globalShortcuts: false, shortcutPause: 'CommandOrControl+Alt+P', shortcutNext: 'CommandOrControl+Alt+N', shortcutMute: 'CommandOrControl+Alt+M',
  decorOverrides: {}, lightRig: {}, sceneCustom: {}, treeDecor: 'model', treeDesign: null, lightProgram: null,
  ...WEATHER_DEFAULTS,
  ...GARLAND_DEFAULTS,
  ...EFFECT_DEFAULTS,
  ...BASE_WINDOW_DEFAULTS
};

// Raccourci au format « Modificateur+…+Touche » (au moins un modificateur, hors Maj seule).
export const SHORTCUT_KEYS = ['shortcutPause', 'shortcutNext', 'shortcutMute'];
export const validShortcut = value => typeof value === 'string' &&
  /^(?=.*(?:CommandOrControl|Control|Alt|Super)\+)(?:(?:CommandOrControl|Control|Alt|Shift|Super)\+){1,4}(?:[A-Z0-9]|F[1-9]|F1[0-9]|Space|Up|Down|Left|Right)$/.test(value);

// Réglages fins du décor : { famille: { paramètre: valeur } }, valeurs de COMPONENT_FAMILIES
// (bornes, entiers, #rrggbb, bool, enum). Tout ce qui est inconnu ou hors schéma est ignoré.
export const DECOR_OVERRIDE_LIMIT = 80;
export function sanitizeDecorOverrides(input) {
  const result = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return result;
  let count = 0;
  for (const [family, params] of Object.entries(input)) {
    if (!isComponentFamily(family) || !params || typeof params !== 'object' || Array.isArray(params)) continue;
    const schema = COMPONENT_FAMILIES[family].params;
    for (const [key, value] of Object.entries(params)) {
      if (count >= DECOR_OVERRIDE_LIMIT || !Object.hasOwn(schema, key) || !validateParam(schema[key], value)) continue;
      (result[family] ??= {})[key] = schema[key].type === 'color' ? value.toLowerCase() : value;
      count++;
    }
  }
  return result;
}

const number = (value, min, max, fallback) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value)) : fallback;

export function validateSettings(value) {
  const input = value && typeof value === 'object' ? value : {};
  const result = { version: 1 };
  for (const [key, rule] of Object.entries(schema)) {
    const fallback = defaults[key];
    if (rule.type === 'bool') result[key] = typeof input[key] === 'boolean' ? input[key] : fallback;
    else if (rule.type === 'enum') result[key] = rule.values.includes(input[key]) ? input[key] : fallback;
    else {
      const n = number(input[key], rule.min, rule.max, fallback);
      result[key] = rule.round ? Math.round(n) : n;
    }
  }
  // Personnalisation (src/personal.js) : prénom du cadeau et identifiant de la photo du cadre.
  result.giftName = typeof input.giftName === 'string' ? input.giftName.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 120) : '';
  // Couleurs « Personnalisées » : chaîne hex séparée par des virgules (le tri des entrées valides est fait par parseLightColors).
  result.lightCustomColors = typeof input.lightCustomColors === 'string' ? input.lightCustomColors.replace(/[^0-9a-fA-F#, ]/g, '').slice(0, 120) : defaults.lightCustomColors;
  result.framePhoto = typeof input.framePhoto === 'string' && /^[a-z0-9]{1,24}$/.test(input.framePhoto) ? input.framePhoto : '';
  // Réglages fins du décor (voir sanitizeDecorOverrides) : visuels, donc dans la clé de précalcul.
  result.decorOverrides = sanitizeDecorOverrides(input.decorOverrides);
  // Studio de lumière (src/light-rig.js).
  result.lightRig = sanitizeLightRig(input.lightRig);
  result.sceneCustom = sanitizeSceneCustom(input.sceneCustom);
  // Programme de clignotement dessiné dans l'éditeur (src/blink-program.js).
  result.lightProgram = cleanProgram(input.lightProgram) ?? null;
  // Décoration dessinée pour le sapin de la scène : elle passe devant la disposition choisie (treeDecor).
  result.treeDesign = cleanDesign(input.treeDesign) ?? null;
  result.weatherProgram = sanitizeProgram(input.weatherProgram);
  for (const key of SHORTCUT_KEYS) result[key] = validShortcut(input[key]) ? input[key] : defaults[key];
  result.favorites = Array.isArray(input.favorites) ? [...new Set(input.favorites.filter(scene => SCENES.includes(scene)))] : [];
  result.wallpaperMonitors = Array.isArray(input.wallpaperMonitors)
    ? [...new Set(input.wallpaperMonitors.filter(id => typeof id === 'string' && id.length > 0 && id.length <= 128))].slice(0, 16) : [];
  // Scène choisie par écran (identifiant d'écran → identifiant de scène) ; absente = scène de l'aperçu.
  result.wallpaperScenes = {};
  if (input.wallpaperScenes && typeof input.wallpaperScenes === 'object' && !Array.isArray(input.wallpaperScenes)) {
    for (const [screen, scene] of Object.entries(input.wallpaperScenes)) {
      if (Object.keys(result.wallpaperScenes).length >= 16) break;
      if (screen.length > 0 && screen.length <= 64 && SCENES.includes(scene)) result.wallpaperScenes[screen] = scene;
    }
  }
  // Réglages antérieurs (sans répartition) : les scènes par écran déjà choisies restent en vigueur.
  if (input.wallpaperLayout === undefined && Object.keys(result.wallpaperScenes).length) result.wallpaperLayout = 'perScreen';
  return result;
}

// Affichage compact : démo web (VITE_DEMO) ou petit écran tactile, dans le navigateur seulement.
// L'application de bureau (Tauri) n'est jamais concernée.
export function compactDisplay(env = globalThis) {
  if (env.__TAURI_INTERNALS__) return false;
  if (import.meta.env?.VITE_DEMO === '1') return true;
  const matches = query => !!env.matchMedia?.(query).matches;
  return matches('(max-width: 640px)') || matches('(pointer: coarse) and (max-width: 1024px)');
}

// Rendu allégé : ni post-traitement, ni ombres, ni anticrénelage (profils minimal, économie et télé). Le moteur
// y réduit aussi ce qui ne dépend pas de la définition : lumières d'appoint, pas de lancer du feu, simulation.
export const liteRendering = settings => !settings.bloom && !settings.ao && !settings.shadows && settings.antialias === 'off';

// Lumière photo du temps réel (src/photo-live.js) : qualités haute et moyenne seulement. Les rendus allégés et les
// profils bas gardent leurs lumières d'origine.
export const photoLiveEnabled = settings => !liteRendering(settings) && !['minimal', 'economy', 'tv'].includes(settings.profile) &&
  !(settings.treeQuality === 'low' && settings.fireQuality === 'low');

// Navigateur d'un téléviseur ou d'un boîtier (Tizen, webOS, Android TV, Fire TV, Roku, Chromecast, HbbTV…).
export function tvDevice(env = globalThis) {
  const agent = env.navigator?.userAgent ?? '';
  return /SMART-?TV|SmartTV|Tizen|Web0S|webOS|HbbTV|NetCast|VIDAA|Roku|CrKey|BRAVIA|AFT[A-Z]|GoogleTV|Android[^)]*\bTV\b|AppleTV|Large Screen/i.test(agent);
}

export function loadSettings(storage) {
  try {
    const stored = storage.getItem('winterlight.settings.v1');
    // Aucun réglage enregistré : profil « télé » sur un téléviseur, « économie » sur affichage compact.
    if (stored === null && tvDevice()) return validateSettings({ ...defaults, profile: 'tv', ...profiles.tv });
    if (stored === null && compactDisplay()) return validateSettings({ ...defaults, profile: 'economy', ...profiles.economy });
    return validateSettings(JSON.parse(stored));
  }
  catch { return validateSettings(defaults); }
}

export function saveSettings(storage, settings) {
  try { storage.setItem('winterlight.settings.v1', JSON.stringify(validateSettings(settings))); return true; }
  catch { return false; }
}

export function exportSettings(settings) {
  return JSON.stringify({ format: 'winterlight-settings', version: 1, settings: validateSettings(settings) }, null, 2);
}

export function importSettings(text) {
  const backup = JSON.parse(text);
  if (!backup || typeof backup !== 'object' || Array.isArray(backup) ||
      backup.format !== 'winterlight-settings' || backup.version !== 1 ||
      !backup.settings || typeof backup.settings !== 'object' || Array.isArray(backup.settings) ||
      backup.settings.version !== 1) {
    throw new Error('Format ou version de sauvegarde non pris en charge.');
  }
  return validateSettings(backup.settings);
}
