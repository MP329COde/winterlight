// Profils par écran : logique pure (sans DOM), testée dans test/screen-profiles.test.js.
// Un profil règle un écran du bureau (ambiance, luminosité, cadence, résolution, particules, qualité,
// pause, rotation) sans toucher aux réglages généraux. Tout reste local : le profil est enregistré dans
// le stockage du navigateur (clé « winterlight.screens.v1 », par identifiant d'écran) et transmis aux
// fenêtres du bureau avec les réglages, hors de validateSettings (donc hors de la clé de précalcul).
import { looks, profiles } from './settings.js';

export const SCREENS_KEY = 'winterlight.screens.v1';
export const SCREENS_VERSION = 1;
export const MAX_SCREENS = 16;
export const MAX_SCREENS_BYTES = 16 * 1024;
export const EMBED_KEY = '__screenProfiles';
export const QUALITIES = ['economy', 'balanced', 'high'];
export const LOOKS = Object.keys(looks).filter(name => name !== 'custom');
export const LIMITS = {
  exposure: { min: .3, max: 2.5, step: .05, decimals: 2 },
  fps: { min: 5, max: 144, step: 1, decimals: 0 },
  scale: { min: .25, max: 1.5, step: .05, decimals: 2 },
  particles: { min: 0, max: 400, step: 10, decimals: 0 }
};
const ID_PATTERN = /^[^\u0000-\u001f\u007f]{1,128}$/;
const SCENE_PATTERN = /^[a-z0-9][a-z0-9-]{0,40}$/;
const FORBIDDEN_IDS = new Set(['__proto__', 'constructor', 'prototype']);

export const defaultProfile = () => ({
  look: '', quality: '', exposure: null, fps: null, scale: null, particles: null,
  paused: false, rotation: 'inherit', pinned: '', pinnedPhoto: null
});

/** Nombre borné et arrondi ; absent ou non numérique → null (« comme le réglage général »). */
export function boundedNumber(value, key) {
  const limit = LIMITS[key];
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const clamped = Math.min(limit.max, Math.max(limit.min, n));
  const factor = 10 ** limit.decimals;
  return Math.round(clamped * factor) / factor;
}

export function sanitiseProfile(raw) {
  const profile = defaultProfile();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return profile;
  if (LOOKS.includes(raw.look)) profile.look = raw.look;
  if (QUALITIES.includes(raw.quality)) profile.quality = raw.quality;
  for (const key of Object.keys(LIMITS)) profile[key] = boundedNumber(raw[key], key);
  profile.paused = raw.paused === true;
  if (raw.rotation === 'off') {
    profile.rotation = 'off';
    if (typeof raw.pinned === 'string' && SCENE_PATTERN.test(raw.pinned)) {
      profile.pinned = raw.pinned;
      if (raw.pinned === 'photo' && Number.isInteger(raw.pinnedPhoto) && raw.pinnedPhoto >= 0 && raw.pinnedPhoto < 1000) profile.pinnedPhoto = raw.pinnedPhoto;
    }
  }
  return profile;
}

export function isDefaultProfile(profile) {
  const base = defaultProfile(), clean = sanitiseProfile(profile);
  return Object.keys(base).every(key => clean[key] === base[key]);
}

export const validScreenId = id => typeof id === 'string' && ID_PATTERN.test(id) && !FORBIDDEN_IDS.has(id);

/** Profils bruts → { identifiant d'écran: profil } ; au plus 16 écrans, profils par défaut omis. */
export function sanitiseScreens(raw) {
  const result = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  for (const [id, value] of Object.entries(raw)) {
    if (Object.keys(result).length >= MAX_SCREENS) break;
    if (!validScreenId(id)) continue;
    const profile = sanitiseProfile(value);
    if (!isDefaultProfile(profile)) result[id] = profile;
  }
  return result;
}

/** Texte JSON → profils ; texte trop gros ou corrompu → aucun profil. */
export function parseScreens(text) {
  if (typeof text !== 'string' || text.length > MAX_SCREENS_BYTES) return {};
  try { return sanitiseScreens(JSON.parse(text)?.screens); } catch { return {}; }
}

export function serialiseScreens(screens) {
  const text = JSON.stringify({ version: SCREENS_VERSION, screens: sanitiseScreens(screens) });
  return text.length > MAX_SCREENS_BYTES ? JSON.stringify({ version: SCREENS_VERSION, screens: {} }) : text;
}

export function loadScreens(storage) {
  try { return parseScreens(storage?.getItem(SCREENS_KEY) ?? ''); } catch { return {}; }
}

export function saveScreens(storage, screens) {
  try { storage?.setItem(SCREENS_KEY, serialiseScreens(screens)); return true; } catch { return false; }
}

// ——— Modifications (sans effet de bord : renvoient de nouveaux profils) ———
export function setScreenProfile(screens, id, patch) {
  if (!validScreenId(id)) return screens;
  const next = sanitiseScreens(screens);
  const profile = sanitiseProfile({ ...(next[id] ?? defaultProfile()), ...patch });
  if (isDefaultProfile(profile)) delete next[id]; else next[id] = profile;
  return sanitiseScreens(next);
}

export const resetScreenProfile = (screens, id) => {
  const next = sanitiseScreens(screens);
  delete next[id];
  return next;
};

/** Copie le profil de `from` vers chacun des écrans `targets` (un profil par défaut efface le leur). */
export function copyScreenProfile(screens, from, targets) {
  const next = sanitiseScreens(screens);
  const source = next[from] ?? defaultProfile();
  for (const id of targets) {
    if (id === from || !validScreenId(id)) continue;
    if (isDefaultProfile(source)) delete next[id]; else next[id] = { ...source };
  }
  return sanitiseScreens(next);
}

// ——— Application ———
/**
 * Réglages d'un fond de bureau une fois le profil de son écran appliqué. À appeler AVANT
 * wallpaperSettings (host-rules.js), qui borne ensuite selon la batterie et la mémoire :
 * un profil ne peut donc pas contourner les économies automatiques.
 */
export function applyScreenProfile(settings, raw) {
  const profile = sanitiseProfile(raw);
  if (isDefaultProfile(profile)) return settings;
  let result = { ...settings };
  if (profile.quality) result = { ...result, ...profiles[profile.quality], profile: profile.quality };
  if (profile.look) result = { ...result, look: profile.look, ...looks[profile.look] };
  if (profile.exposure !== null) result.exposure = profile.exposure;
  // Cadence et résolution données pour cet écran : valeurs finales (le plafond général du bureau ne s'y ajoute pas).
  if (profile.fps !== null) result = { ...result, fps: profile.fps, wallpaperFps: profile.fps };
  if (profile.scale !== null) result = { ...result, scale: 1, wallpaperScale: profile.scale };
  if (profile.particles !== null) result.particles = profile.particles;
  if (profile.rotation === 'off' && profile.pinned) {
    result.scene = profile.pinned;
    if (profile.pinned === 'photo' && profile.pinnedPhoto !== null) result.photoIndex = profile.pinnedPhoto;
  }
  return result;
}

export const screenPaused = raw => !!raw && raw.paused === true;

/** Réglages + profils en un seul texte pour la synchronisation native (champ ajouté, ignoré par validateSettings). */
export function embedScreens(settings, screens) {
  const clean = sanitiseScreens(screens);
  return JSON.stringify({ ...settings, [EMBED_KEY]: clean });
}

/** Profils joints à une charge utile de synchronisation ; null si la charge n'en porte pas. */
export function extractScreens(payload) {
  if (!payload || typeof payload !== 'object' || !(EMBED_KEY in payload)) return null;
  return sanitiseScreens(payload[EMBED_KEY]);
}
