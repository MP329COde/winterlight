// Préréglages de personnalisation : un ensemble nommé de réglages visuels, enregistrable,
// applicable, exportable et importable. Module pur : ni DOM ni WebGL.
import { validateSettings, defaults, sanitizeDecorOverrides } from './settings.js';
import { sanitizeLightRig } from './light-rig.js';
import { visualSettings } from './photo-bake.js';

export const PRESET_STORAGE_KEY = 'winterlight.presets.v1';
export const PRESET_LIMIT = 30;
const NAME_LENGTH = 40;
const DEFAULT_NAME = 'Préréglage';

// Réglages qu'un préréglage ne transporte jamais : la scène, la répartition des écrans,
// les favoris et les contenus personnels (prénom, photos) appartiennent à l'installation.
const PRESET_EXCLUDED = new Set([
  'scene', 'photoIndex', 'framePhoto', 'giftName', 'favorites', 'wallpaperMonitors', 'wallpaperScenes'
]);

const cleanName = name => (typeof name === 'string' ? name.trim().slice(0, NAME_LENGTH) : '') || DEFAULT_NAME;

// Ne garde que les clés connues (celles de defaults) hors contenus propres à l'installation.
// Réglages fins du décor (decorOverrides) : validés à l'import, comme à l'application.
function knownValues(values) {
  return Object.fromEntries(Object.entries(values)
    .filter(([key]) => key in defaults && !PRESET_EXCLUDED.has(key))
    .map(([key, value]) => [key, key === 'decorOverrides' ? sanitizeDecorOverrides(value) : key === 'lightRig' ? sanitizeLightRig(value) : value]));
}

export function capturePreset(name, settings) {
  const values = knownValues(visualSettings(settings));
  return { name: cleanName(name), created: Date.now(), values };
}

export function applyPreset(settings, preset) {
  const values = knownValues(preset.values ?? {});
  // Préréglage sans éclairage enregistré : celui d'origine.
  return validateSettings({ ...settings, lightRig: {}, ...values, profile: 'custom' });
}

export function loadPresets(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage.getItem(PRESET_STORAGE_KEY));
    if (!Array.isArray(list)) return [];
    return list
      .filter(item => item && typeof item === 'object' && item.values && typeof item.values === 'object')
      .slice(0, PRESET_LIMIT)
      .map(item => ({ name: cleanName(item.name), created: Number.isFinite(item.created) ? item.created : 0, values: knownValues(item.values) }));
  } catch {
    return [];
  }
}

export function savePresets(list, storage = globalThis.localStorage) {
  try {
    storage.setItem(PRESET_STORAGE_KEY, JSON.stringify(list.slice(0, PRESET_LIMIT)));
    return true;
  } catch {
    return false;
  }
}

export function exportPreset(preset) {
  return JSON.stringify({ format: 'winterlight-preset', version: 1, preset }, null, 2);
}

export function importPreset(text) {
  const backup = JSON.parse(text);
  if (!backup || typeof backup !== 'object' || Array.isArray(backup) ||
      backup.format !== 'winterlight-preset' || backup.version !== 1 ||
      !backup.preset || typeof backup.preset !== 'object' || Array.isArray(backup.preset) ||
      !backup.preset.values || typeof backup.preset.values !== 'object' || Array.isArray(backup.preset.values)) {
    throw new Error('Format de préréglage non pris en charge.');
  }
  return {
    name: cleanName(backup.preset.name),
    created: Number.isFinite(backup.preset.created) ? backup.preset.created : Date.now(),
    values: knownValues(backup.preset.values)
  };
}
