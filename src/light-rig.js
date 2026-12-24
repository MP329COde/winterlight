// Studio de lumière : ce que l'utilisateur change à l'éclairage d'une scène, par famille de sources, plus ses
// propres lampes. Module pur (ni DOM ni three) : schéma, validation, ambiances prêtes, animations.
// Un rig vide ({}) laisse chaque scène exactement comme elle a été composée.
import { smoothNoise } from './lighting.js';

// Familles de sources, dans l'ordre d'affichage.
export const LIGHT_GROUPS = {
  sky: 'Lumière ambiante', moon: 'Lune et ciel', fire: 'Feu', candles: 'Bougies', lamps: 'Lampes', strings: 'Guirlandes', windows: 'Fenêtres éclairées'
};
export const LIGHT_MOTIONS = {
  natural: 'D’origine', candle: 'Flamme', breathe: 'Respiration', pulse: 'Battement lent', bulb: 'Vieille ampoule', rainbow: 'Couleurs changeantes'
};
export const LAMP_LOOKS = { none: 'Lumière seule', globe: 'Globe', candle: 'Bougie', paper: 'Lanterne en papier', star: 'Étoile' };
export const LAMP_LIMIT = 6;
const SCENE_LIMIT = 40;

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (value, min, max, fallback) => typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(max, Math.max(min, value)) * 1000) / 1000 : fallback;
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const pick = (value, table, fallback) => Object.hasOwn(table, value) ? value : fallback;

export const GROUP_DEFAULTS = { power: 1, warmth: 0, color: '', motion: 'natural' };
export const GLOBAL_DEFAULTS = { moonTurn: 0, moonHeight: 0, shadowSoft: 1, shadowDepth: 1, halo: 0 };
const GLOBAL_RANGES = { moonTurn: [-180, 180], moonHeight: [-1, 1], shadowSoft: [0, 3], shadowDepth: [0, 1], halo: [0, 1] };
export const LAMP_DEFAULTS = { color: '#ffb873', power: 1, reach: 6, height: 0, motion: 'natural', look: 'globe', shadow: false };

function cleanGroup(input) {
  const group = { power: clamp(input.power, 0, 3, 1), warmth: clamp(input.warmth, -1, 1, 0), color: HEX.test(input.color) ? input.color.toLowerCase() : '', motion: pick(input.motion, LIGHT_MOTIONS, 'natural') };
  return Object.fromEntries(Object.entries(group).filter(([key, value]) => value !== GROUP_DEFAULTS[key]));
}
function cleanLamp(input) {
  if (!plain(input) || !Array.isArray(input.at) || input.at.length !== 3 || !input.at.every(Number.isFinite)) return null;
  return {
    at: input.at.map(value => clamp(value, -60, 60, 0)), color: HEX.test(input.color) ? input.color.toLowerCase() : LAMP_DEFAULTS.color,
    power: clamp(input.power, 0, 4, 1), reach: clamp(input.reach, 1, 20, 6), height: clamp(input.height, 0, 6, 0),
    motion: pick(input.motion, LIGHT_MOTIONS, 'natural'), look: pick(input.look, LAMP_LOOKS, 'globe'), shadow: input.shadow === true
  };
}

// Forme canonique : seules les valeurs changées sont gardées, dans un ordre fixe (clé de précalcul stable).
export function sanitizeLightRig(input) {
  const rig = {};
  if (!plain(input)) return rig;
  if (plain(input.groups)) {
    const groups = {};
    for (const id of Object.keys(LIGHT_GROUPS)) if (plain(input.groups[id])) { const group = cleanGroup(input.groups[id]); if (Object.keys(group).length) groups[id] = group; }
    if (Object.keys(groups).length) rig.groups = groups;
  }
  for (const [key, [min, max]] of Object.entries(GLOBAL_RANGES)) { const value = clamp(input[key], min, max, GLOBAL_DEFAULTS[key]); if (value !== GLOBAL_DEFAULTS[key]) rig[key] = value; }
  if (plain(input.lamps)) {
    const lamps = {};
    for (const scene of Object.keys(input.lamps).sort()) {
      if (Object.keys(lamps).length >= SCENE_LIMIT) break;
      if (!/^[a-z0-9-]{1,64}$/.test(scene) || !Array.isArray(input.lamps[scene])) continue;
      const list = input.lamps[scene].slice(0, LAMP_LIMIT).map(cleanLamp).filter(Boolean);
      if (list.length) lamps[scene] = list;
    }
    if (Object.keys(lamps).length) rig.lamps = lamps;
  }
  return rig;
}
export const isNeutralRig = rig => !Object.keys(sanitizeLightRig(rig)).length;
export const groupOf = (rig, id) => ({ ...GROUP_DEFAULTS, ...rig?.groups?.[id] });
export const globalOf = (rig, key) => rig?.[key] ?? GLOBAL_DEFAULTS[key];
// Les compositions photo partagent une scène : chacune garde ses lampes.
export const lampScene = settings => settings.scene === 'photo' ? `photo-${settings.photoIndex ?? 0}` : settings.scene;
export const lampsOf = (rig, settings) => rig?.lamps?.[lampScene(settings)] ?? [];
export const withGroup = (rig, id, patch) => sanitizeLightRig({ ...rig, groups: { ...rig?.groups, [id]: { ...groupOf(rig, id), ...patch } } });
export const withGlobal = (rig, patch) => sanitizeLightRig({ ...rig, ...patch });
export const withLamps = (rig, settings, list) => sanitizeLightRig({ ...rig, lamps: { ...rig?.lamps, [lampScene(settings)]: list } });

// Teinte d'une source, en facteurs linéaires : −1 = froide, 0 = d'origine, 1 = chaude.
const linear = value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
export const hexToLinear = hex => [1, 3, 5].map(at => linear(parseInt(hex.slice(at, at + 2), 16) / 255));
export function warmthTint(warmth) {
  const w = Math.abs(warmth), tint = warmth >= 0 ? [1 + .22 * w, 1 - .12 * w, 1 - .62 * w] : [1 - .5 * w, 1 - .1 * w, 1 + .45 * w];
  // Même clarté perçue quelle que soit la teinte : seule la couleur change.
  const light = tint[0] * .2126 + tint[1] * .7152 + tint[2] * .0722;
  return tint.map(value => value / light);
}
// Couleur choisie, appliquée en gardant la clarté de la source d'origine.
export function tinted(rgb, hex) {
  const target = hexToLinear(hex), weight = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
  // Une couleur très saturée (bleu) demanderait un gain énorme : borné.
  const gain = Math.min(4, weight(rgb) / Math.max(.02, weight(target)));
  return target.map(value => value * gain);
}
export function rainbowHex(time, seed = 0) {
  const hue = ((time * .035 + seed * .37) % 1 + 1) % 1 * 6, x = 1 - Math.abs(hue % 2 - 1);
  const [r, g, b] = [[1, x, 0], [x, 1, 0], [0, 1, x], [0, x, 1], [x, 0, 1], [1, 0, x]][Math.floor(hue) % 6];
  return '#' + [r, g, b].map(value => Math.round((.25 + .75 * value) * 255).toString(16).padStart(2, '0')).join('');
}

// Niveau d'une source à l'instant t (déterministe : même image au même instant).
export function motionLevel(motion, time, seed = 0) {
  const t = time + seed * 13.7;
  if (motion === 'candle') return 1 + .1 * smoothNoise(t * 2.1) + .07 * smoothNoise(t * 6.3 + 9) - .16 * Math.max(0, smoothNoise(t * .7 + 31) - .55);
  if (motion === 'breathe') return .78 + .22 * Math.sin(t * .9);
  if (motion === 'pulse') return .62 + .38 * (.5 + .5 * Math.sin(t * .42)) ** 2;
  if (motion === 'bulb') {
    // Contact fatigué : stable presque toujours, avec de courtes chutes groupées.
    const fault = smoothNoise(t * .5 + 5) > .45 ? 1 : 0;
    return 1 - .025 * (1 + Math.sin(t * 38)) - fault * .55 * Math.max(0, smoothNoise(t * 11));
  }
  return 1;
}

const g = (power, warmth = 0, motion = 'natural', color = '') => ({ power, warmth, motion, color });
// Ambiances prêtes : elles remplacent les familles et les réglages globaux, jamais les lampes posées.
export const LIGHT_SCENES = [
  { id: 'origin', label: 'D’origine', hint: 'L’éclairage composé pour chaque scène.', swatch: ['#3b2415', '#d79a55', '#8fb3d9'], rig: {} },
  { id: 'candlelight', label: 'Veillée aux bougies', hint: 'Lampes éteintes, flammes vives.', swatch: ['#120a06', '#b4561b', '#ffc46b'],
    rig: { groups: { sky: g(.35, .4), moon: g(.4), fire: g(1.15), candles: g(3, .15, 'candle'), lamps: g(.08), strings: g(.55, .3), windows: g(.7, .3, 'candle') }, shadowSoft: 1.6, halo: .35 } },
  { id: 'golden', label: 'Soirée dorée', hint: 'Tout s’allume, chaud et enveloppant.', swatch: ['#4a2510', '#e59a3d', '#ffe0a0'],
    rig: { groups: { sky: g(1.5, .55), moon: g(.8, .3), fire: g(1.25), candles: g(1.8, .1), lamps: g(1.5, .35), strings: g(1.3, .3), windows: g(1.3, .25) }, shadowSoft: 1.8, halo: .25 } },
  { id: 'moonlit', label: 'Clair de lune', hint: 'La lune seule, longue et bleutée.', swatch: ['#071022', '#3c5f98', '#d6e6ff'],
    rig: { groups: { sky: g(1.5, -.5), moon: g(2.6, -.2), fire: g(.3), candles: g(.4), lamps: g(0), strings: g(.15), windows: g(.35) }, moonHeight: -.25, shadowSoft: .7 } },
  { id: 'polar', label: 'Nuit polaire', hint: 'Froid profond, lueurs rares.', swatch: ['#04121f', '#1f6f86', '#a8f0e6'],
    rig: { groups: { sky: g(.8, -.8), moon: g(1.3, -.7), lamps: g(.5, -.35), strings: g(1.1, -.8, 'breathe'), windows: g(.8, .1) }, halo: .3 } },
  { id: 'party', label: 'Soir de fête', hint: 'Guirlandes en couleurs changeantes.', swatch: ['#c2273a', '#2fa36b', '#f0b63e'],
    rig: { groups: { sky: g(.7), fire: g(1.1), lamps: g(.6, .2), strings: g(2, 0, 'rainbow'), candles: g(1.4) }, halo: .3 } },
  { id: 'cinema', label: 'Cinéma', hint: 'Contraste chaud et froid, ombres nettes.', swatch: ['#0c1a26', '#1f6275', '#ff8b3d'],
    rig: { groups: { sky: g(.45, -.6), moon: g(1.7, -.6), fire: g(1.3, .3), candles: g(1.5, .4), lamps: g(1.2, .5), strings: g(.9, .3), windows: g(1.2, .5) }, shadowSoft: .6, halo: .3 } },
  { id: 'embers', label: 'Dernières braises', hint: 'Un feu qui s’éteint, presque la nuit.', swatch: ['#0a0504', '#6b1d0b', '#ff5a1e'],
    rig: { groups: { sky: g(.25), moon: g(.7, -.2), fire: g(.6, .7, 'breathe'), candles: g(.3), lamps: g(0), strings: g(.1), windows: g(.2) } } },
  { id: 'softbox', label: 'Matin doux', hint: 'Lumière large, ombres légères.', swatch: ['#b9c8d6', '#f3e3cb', '#ffffff'],
    rig: { groups: { sky: g(2.6, -.05), moon: g(1.5, .25), fire: g(.8), lamps: g(.7), strings: g(.6), candles: g(.6) }, shadowSoft: 2.6, shadowDepth: .6 } },
  { id: 'oldhouse', label: 'Vieille maison', hint: 'Des ampoules fatiguées qui vacillent.', swatch: ['#1a140d', '#8a6a35', '#e8cf8a'],
    rig: { groups: { sky: g(.6, .3), moon: g(.9), lamps: g(.95, .5, 'bulb'), candles: g(1.6, .2, 'candle'), strings: g(.6, .5, 'bulb'), windows: g(.9, .5, 'bulb') }, halo: .2 } }
];
export const applyLightScene = (rig, id) => sanitizeLightRig({ ...LIGHT_SCENES.find(item => item.id === id)?.rig, lamps: rig?.lamps });
// Ambiance correspondant au rig courant (lampes à part), sinon null.
export function matchingScene(rig) {
  const look = value => { const { lamps, ...rest } = sanitizeLightRig(value); return JSON.stringify(rest); };
  const current = look(rig);
  return LIGHT_SCENES.find(item => look(item.rig) === current)?.id ?? null;
}
