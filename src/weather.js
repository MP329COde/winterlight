// Météo personnalisable : couche de neige permanente, répartition de la neige, nuages et programme
// (suite d'étapes qui peut tourner en boucle). Logique pure, testée dans test/weather.test.js.
//
// Une scène (content/scenes/*.json) impose une valeur en la plaçant dans ses `settings` : elle prime
// sur les réglages de l'utilisateur, et l'interface la montre verrouillée. Son bloc `weather` décrit
// la géométrie : `snowArea` (où tombe la neige) et `shelter` (pièce où elle ne tombe jamais).

const range = (min, max, value) => ({ min, max, value });

// Réglages numériques de météo : bornes et valeur par défaut (celle qui ne change rien à l'image).
export const WEATHER_RANGES = {
  snowPermanent: range(0, 1.5, 0),   // couche que ni la fonte ni l'épaisseur ne peuvent retirer
  snowEdges: range(-1, 1, 0),        // neige au sol : > 0 plus sur les côtés, < 0 plus au centre
  snowfallEdges: range(-1, 1, 0),    // même répartition pour les flocons qui tombent
  snowAmount: range(0, 3, 1),        // quantité de flocons
  cloudCover: range(0, 2, 1),        // couverture du ciel
  cloudDrift: range(-6, 6, 1),       // vitesse de déplacement, négative = vers la gauche
  cloudLoop: range(0, 600, 0),       // durée de la boucle des nuages en secondes, 0 = sans fin
  cloudBand: range(0, 1, 0),         // largeur du couloir de passage, 0 = tout le ciel
  cloudPath1: range(0, 1, .5), cloudPath2: range(0, 1, .5), cloudPath3: range(0, 1, .5), cloudPath4: range(0, 1, .5),
  snowSway: range(0, 3, 1),          // balancement des flocons
  rainAmount: range(0, 2, 0),        // pluie, 0 = aucune
  lightning: range(0, 1, 0),         // fréquence des éclairs, 0 = aucun
  wetAmount: range(0, 1, 1),         // surfaces mouillées par la pluie, 0 = désactivé
  wetSpots: range(0, 1, 1)           // auréoles et gouttes sur les surfaces mouillées, 0 = sans
};
export const WEATHER_FLAGS = { cloudsEverywhere: false, weatherLoop: true };
// Teinte des flocons : multiplie la couleur du modèle de neige.
export const SNOW_COLORS = { white: '#ffffff', blue: '#cfe0ff', gold: '#ffe2a8', pink: '#ffd3e4' };
export const WEATHER_CHOICES = { snowColor: Object.keys(SNOW_COLORS) };

export const WEATHER_DEFAULTS = Object.freeze({
  ...Object.fromEntries(Object.entries(WEATHER_RANGES).map(([key, rule]) => [key, rule.value])),
  ...WEATHER_FLAGS, snowColor: 'white', weatherProgram: Object.freeze([])
});

// Ce qu'une étape du programme peut faire varier.
export const PROGRAM_KEYS = ['snowAmount', 'wind', 'snowSpeed', 'cloudCover', 'cloudDrift', 'snowfallEdges', 'fogDensity', 'rainAmount', 'lightning'];
const PROGRAM_BOUNDS = { wind: [-1, 1], snowSpeed: [0, 2], fogDensity: [0, .08] };
export const PROGRAM_MAX_STEPS = 24;

const finite = value => typeof value === 'number' && Number.isFinite(value);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Étapes nettoyées : { seconds, ...valeurs }. Tout ce qui est hors schéma est ignoré. */
export function sanitizeProgram(input) {
  if (!Array.isArray(input)) return [];
  const steps = [];
  for (const raw of input.slice(0, PROGRAM_MAX_STEPS)) {
    if (!raw || typeof raw !== 'object' || !finite(raw.seconds)) continue;
    const step = { seconds: clamp(raw.seconds, 1, 3600) };
    for (const key of PROGRAM_KEYS) {
      if (!finite(raw[key])) continue;
      const [min, max] = PROGRAM_BOUNDS[key] ?? [WEATHER_RANGES[key].min, WEATHER_RANGES[key].max];
      step[key] = clamp(raw[key], min, max);
    }
    steps.push(step);
  }
  return steps;
}

export const programDuration = program => program.reduce((sum, step) => sum + step.seconds, 0);

/**
 * Valeurs du programme à l'instant `time` (s). Chaque étape part de ses valeurs et glisse vers celles
 * de la suivante pendant sa durée ; une valeur absente garde le réglage courant (`base`).
 */
export function programAt(program, time, base = {}, loop = true) {
  if (!program?.length) return {};
  const total = programDuration(program);
  let t = loop ? ((time % total) + total) % total : clamp(time, 0, total);
  let index = 0;
  while (index < program.length - 1 && t >= program[index].seconds) t -= program[index++].seconds;
  const step = program[index];
  const next = program[index + 1] ?? (loop ? program[0] : step);
  const k = clamp(t / step.seconds, 0, 1);
  const values = {};
  for (const key of PROGRAM_KEYS) {
    if (!(key in step) && !(key in next)) continue;
    const from = step[key] ?? base[key], to = next[key] ?? base[key];
    if (finite(from) && finite(to)) values[key] = from + (to - from) * k;
  }
  return values;
}

/**
 * Répartition en travers de la scène : u (0..1, gauche → droite) est déplacé pour que la densité soit
 * plus forte sur les côtés (edges > 0) ou au centre (edges < 0). Monotone, les bords restent fixes.
 * Même loi dans le shader des flocons (snow-material.js).
 */
export function spreadAcross(u, edges = 0) {
  return u - edges * .85 * Math.sin(2 * Math.PI * u) / (2 * Math.PI);
}

const BOX_AXES = ['minX', 'maxX', 'minZ', 'maxZ'];
function box(input, extra) {
  if (!input || typeof input !== 'object') return null;
  const out = {};
  for (const key of [...BOX_AXES, ...extra]) {
    if (!finite(input[key])) return null;
    out[key] = clamp(input[key], -200, 200);
  }
  if (out.maxX <= out.minX || out.maxZ <= out.minZ) return null;
  return out;
}

/** Bloc `weather` d'une scène ; null s'il ne contient rien d'utilisable. */
export function sanitizeSceneWeather(input) {
  if (!input || typeof input !== 'object') return null;
  const out = {};
  const area = box(input.snowArea, ['top', 'bottom']) ?? box({ bottom: -.25, ...input.snowArea }, ['top', 'bottom']);
  if (area && area.top > area.bottom) out.snowArea = area;
  const shelter = box(input.shelter, ['minY', 'maxY']);
  if (shelter && shelter.maxY > shelter.minY) out.shelter = shelter;
  return Object.keys(out).length ? out : null;
}
