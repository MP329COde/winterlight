export const profiles = {
  economy: { fps: 15, scale: 0.5, particles: 40, shadows: false, fireQuality: 'low', treeQuality: 'low' },
  balanced: { fps: 30, scale: 0.75, particles: 120, shadows: false, fireQuality: 'medium', treeQuality: 'medium' },
  high: { fps: 60, scale: 1, particles: 240, shadows: true, fireQuality: 'high', treeQuality: 'high' },
  ultra: { fps: 60, scale: 1.5, particles: 400, shadows: true, fireQuality: 'high', treeQuality: 'high' }
};

export const defaults = {
  version: 1, profile: 'balanced', scene: 'fireplace', photoIndex: 0, favorites: [], ...profiles.balanced,
  snow: true, fire: true, smoke: true, embers: true, candles: true, lights: true, aurora: true, stars: true, clouds: true, fog: true, fogDensity: .025, treeMotion: true, treeOrnaments: true, treeSnow: true, treeGifts: true, fireStrength: 1, wind: 0,
  snowSpeed: 1, cameraAngle: 0, cabinLight: 1, audioMaster: .5, audioFire: .5, audioWind: .5, audioForest: .5,
  automatic: false, wallpaperPaused: false, theme: 'midnight'
};

const number = (value, min, max, fallback) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value)) : fallback;

export function validateSettings(value) {
  const input = value && typeof value === 'object' ? value : {};
  return {
    version: 1,
    scene: ['fireplace', 'forest', 'tree', 'night', 'photo', 'cabin'].includes(input.scene) ? input.scene : defaults.scene,
    photoIndex: Math.round(number(input.photoIndex, 0, 15, defaults.photoIndex)),
    favorites: Array.isArray(input.favorites) ? [...new Set(input.favorites.filter(scene => ['fireplace', 'forest', 'tree', 'night', 'photo', 'cabin'].includes(scene)))] : [],
    profile: ['economy', 'balanced', 'high', 'ultra', 'custom'].includes(input.profile) ? input.profile : defaults.profile,
    fps: Math.round(number(input.fps, 10, 60, defaults.fps)),
    scale: number(input.scale, 0.5, 1.5, defaults.scale),
    particles: Math.round(number(input.particles, 0, 400, defaults.particles)),
    shadows: typeof input.shadows === 'boolean' ? input.shadows : defaults.shadows,
    snow: typeof input.snow === 'boolean' ? input.snow : defaults.snow,
    fire: typeof input.fire === 'boolean' ? input.fire : defaults.fire,
    smoke: typeof input.smoke === 'boolean' ? input.smoke : defaults.smoke,
    embers: typeof input.embers === 'boolean' ? input.embers : defaults.embers,
    candles: typeof input.candles === 'boolean' ? input.candles : defaults.candles,
    lights: typeof input.lights === 'boolean' ? input.lights : defaults.lights,
    aurora: typeof input.aurora === 'boolean' ? input.aurora : defaults.aurora,
    stars: typeof input.stars === 'boolean' ? input.stars : defaults.stars,
    clouds: typeof input.clouds === 'boolean' ? input.clouds : defaults.clouds,
    fog: typeof input.fog === 'boolean' ? input.fog : defaults.fog,
    fogDensity: number(input.fogDensity, 0, .08, defaults.fogDensity),
    treeMotion: typeof input.treeMotion === 'boolean' ? input.treeMotion : defaults.treeMotion,
    treeOrnaments: typeof input.treeOrnaments === 'boolean' ? input.treeOrnaments : defaults.treeOrnaments,
    treeSnow: typeof input.treeSnow === 'boolean' ? input.treeSnow : defaults.treeSnow,
    treeGifts: typeof input.treeGifts === 'boolean' ? input.treeGifts : defaults.treeGifts,
    fireStrength: number(input.fireStrength, 0, 2, defaults.fireStrength),
    wind: number(input.wind, -1, 1, defaults.wind),
    snowSpeed: number(input.snowSpeed, 0, 2, defaults.snowSpeed),
    cameraAngle: number(input.cameraAngle, -20, 20, defaults.cameraAngle),
    cabinLight: number(input.cabinLight, 0, 2, defaults.cabinLight),
    audioMaster: number(input.audioMaster, 0, 1, defaults.audioMaster),
    audioFire: number(input.audioFire, 0, 1, defaults.audioFire),
    audioWind: number(input.audioWind, 0, 1, defaults.audioWind),
    audioForest: number(input.audioForest, 0, 1, defaults.audioForest),
    fireQuality: ['low', 'medium', 'high'].includes(input.fireQuality) ? input.fireQuality : defaults.fireQuality,
    treeQuality: ['low', 'medium', 'high'].includes(input.treeQuality) ? input.treeQuality : defaults.treeQuality,
    automatic: typeof input.automatic === 'boolean' ? input.automatic : defaults.automatic,
    wallpaperPaused: typeof input.wallpaperPaused === 'boolean' ? input.wallpaperPaused : defaults.wallpaperPaused,
    theme: ['midnight', 'snowlight', 'system'].includes(input.theme) ? input.theme : defaults.theme
  };
}

export function loadSettings(storage) {
  try { return validateSettings(JSON.parse(storage.getItem('winterlight.settings.v1'))); }
  catch { return { ...defaults }; }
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
