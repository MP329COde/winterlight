// Terrain sculpté : un sol en grille, obtenu en rejouant des gestes (coups de pinceau ou zones remplies).
// Module pur : la scène n'enregistre que les gestes, le relief est recalculé à l'identique partout.

import { cleanWaterSet } from './pond.js';

export const GROUND_SIZE = 64; // m, centré sur l'origine
export const GROUND_CELLS = 256; // 25 cm par case
export const GROUND_LIMITS = { strokes: 400, points: 12000, zone: 64 };
// Surfaces peintes sur le sol : teinte (linéaire) et grain, l'irrégularité d'une case à l'autre.
// Surfaces que la neige laisse voir ; leur rang (1, 2…) désigne la matière dans la carte du sol.
export const SURFACES = Object.fromEntries(['grass', 'drygrass', 'moss', 'leaves', 'soil', 'mud', 'sand', 'gravel', 'paving', 'rock', 'ice', 'bark']
  .map((name, i) => [name, { kind: i + 1 }]));
export const GROUND_OPS = ['raise', 'lower', 'peak', 'flat', 'smooth', 'terrace', 'rough', 'erase', 'snow', 'drift', ...Object.keys(SURFACES), 'water'];
const TERRACE = .6; // m, hauteur d'une marche
const HEIGHT_MIN = -8, HEIGHT_MAX = 14, SIDE = GROUND_CELLS + 1, CELL = GROUND_SIZE / GROUND_CELLS, HALF = GROUND_SIZE / 2;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const smooth = v => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
const round = v => Math.round(v * 100) / 100;
const finite = v => typeof v === 'number' && Number.isFinite(v);

const cleanPoints = (value, max) => Array.isArray(value) && value.length <= max &&
  value.every(p => Array.isArray(p) && p.length === 2 && p.every(v => finite(v) && Math.abs(v) <= 80))
  ? value.map(p => [round(p[0]), round(p[1])]) : null;

// Gestes enregistrés ; undefined si la valeur est inutilisable.
export function cleanStrokes(value) {
  if (!Array.isArray(value) || value.length > GROUND_LIMITS.strokes) return undefined;
  let total = 0;
  const strokes = [];
  for (const item of value) {
    if (!item || !GROUND_OPS.includes(item.op) || !finite(item.r) || !finite(item.f)) return undefined;
    const stroke = { op: item.op, r: round(clamp(item.r, .1, 20)), f: round(clamp(item.f, 0, 12)) };
    if (item.zone !== undefined) {
      const zone = cleanPoints(item.zone, GROUND_LIMITS.zone);
      if (!zone || zone.length < 3) return undefined;
      stroke.zone = zone;
    }
    if (item.fill === true) {
      if (!stroke.zone) return undefined;
      stroke.fill = true;
    } else {
      const path = cleanPoints(item.p, GROUND_LIMITS.points);
      if (!path?.length) return undefined;
      total += path.length;
      stroke.p = path;
    }
    if (finite(item.h)) stroke.h = round(clamp(item.h, HEIGHT_MIN, HEIGHT_MAX));
    // Surface posée en même temps que la forme (creuser dans la roche).
    if (SURFACES[item.paint]) stroke.paint = item.paint;
    if (item.ice === true) stroke.ice = true;
    if (typeof item.look === 'string' && /^[a-z]{1,16}$/.test(item.look)) stroke.look = item.look;
    const set = item.op === 'water' && cleanWaterSet(item.set);
    if (set) stroke.set = set;
    strokes.push(stroke);
  }
  return total <= GROUND_LIMITS.points ? strokes : undefined;
}

export function insidePolygon(points, x, z) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, zi] = points[i], [xj, zj] = points[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function edgeDistance(points, x, z) {
  let best = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, az] = points[j], dx = points[i][0] - ax, dz = points[i][1] - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

export function createField() {
  const count = SIDE * SIDE;
  // water : les eaux versées (graine, niveau, aspect) ; leur étendue se déduit du relief.
  return { height: new Float32Array(count), snow: new Float32Array(count).fill(1), kind: new Uint8Array(count), water: [] };
}
export const cloneField = field => Object.fromEntries(Object.entries(field).map(([key, values]) => [key, values.slice()]));
export const gridPoint = i => -HALF + i * CELL;
// Case de la grille la plus proche d'un point, et son centre.
export const cellAt = (x, z) => clamp(Math.round((z + HALF) / CELL), 0, GROUND_CELLS) * SIDE + clamp(Math.round((x + HALF) / CELL), 0, GROUND_CELLS);
export const cellPoint = index => [gridPoint(index % SIDE), gridPoint(Math.floor(index / SIDE))];
export const GRID_SIDE = SIDE, GRID_HALF = HALF, GRID_CELLS = GROUND_CELLS;

export function heightAt(field, x, z) {
  const u = clamp((x + HALF) / CELL, 0, GROUND_CELLS), v = clamp((z + HALF) / CELL, 0, GROUND_CELLS);
  const i = Math.min(GROUND_CELLS - 1, Math.floor(u)), j = Math.min(GROUND_CELLS - 1, Math.floor(v)), a = u - i, b = v - j;
  const h = (p, q) => field.height[q * SIDE + p];
  return h(i, j) * (1 - a) * (1 - b) + h(i + 1, j) * a * (1 - b) + h(i, j + 1) * (1 - a) * b + h(i + 1, j + 1) * a * b;
}

// Cases d'un rectangle du monde ; le bord du sol reste à zéro pour se raccorder à la plaine.
function each(minX, minZ, maxX, maxZ, run) {
  const from = v => clamp(Math.ceil((v + HALF) / CELL), 1, GROUND_CELLS - 1), to = v => clamp(Math.floor((v + HALF) / CELL), 1, GROUND_CELLS - 1);
  for (let j = from(minZ); j <= to(maxZ); j++) for (let i = from(minX); i <= to(maxX); i++) run(j * SIDE + i, gridPoint(i), gridPoint(j));
}

// Bosses irrégulières d'environ un mètre, identiques à chaque relecture.
const hash = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
function noise(index) {
  const u = (index % SIDE) / 4, v = Math.floor(index / SIDE) / 4, i = Math.floor(u), j = Math.floor(v), a = smooth(u - i), b = smooth(v - j);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
}

// Couvre la neige ; la matière d'une case passe à la nouvelle dès qu'elle en occupe une bonne part.
function cover(field, surface, index, k) {
  const { snow, kind } = field, next = 1 - snow[index] + snow[index] * k;
  if (next > 0 && k / next >= .35) kind[index] = surface.kind;
  snow[index] *= 1 - k;
}

function change(field, stroke, index, weight, before) {
  const { height, snow } = field, { op, f } = stroke;
  // La couverture prend franchement ; les gestes de forme dosent selon la force.
  const k = Math.min(1, weight * (op === 'smooth' ? Math.max(.15, f) : .7 + f)), dose = Math.min(1, weight * Math.max(.15, f) * 1.5);
  const surface = SURFACES[op];
  if (surface) {
    cover(field, surface, index, k);
  } else if (op === 'raise' || op === 'peak') height[index] += f * weight;
  else if (op === 'lower') height[index] -= f * weight;
  else if (op === 'flat') height[index] += ((stroke.h ?? 0) - height[index]) * dose;
  else if (op === 'terrace') height[index] += (Math.round(height[index] / TERRACE) * TERRACE - height[index]) * dose;
  else if (op === 'rough') height[index] += (noise(index) - .5) * f * weight * .7;
  else if (op === 'erase') { height[index] -= height[index] * dose; snow[index] += (1 - snow[index]) * k; }
  else if (op === 'smooth') {
    const around = (before[index - 1] + before[index + 1] + before[index - SIDE] + before[index + SIDE] + before[index - SIDE - 1] + before[index - SIDE + 1] + before[index + SIDE - 1] + before[index + SIDE + 1]) / 8;
    height[index] += (around - height[index]) * k;
  } else if (op === 'drift') {
    // Tas de neige : monte en bosses douces et se couvre de blanc.
    height[index] += f * weight * (.35 + .5 * noise(index));
    snow[index] += (1 - snow[index]) * k;
  } else if (op === 'snow') {
    height[index] += .12 * f * weight;
    snow[index] += (1 - snow[index]) * k;
  }
  if (stroke.paint) cover(field, SURFACES[stroke.paint], index, Math.min(1, weight * 2));
  height[index] = clamp(height[index], HEIGHT_MIN, HEIGHT_MAX);
}

// Un coup de pinceau au point (x, z).
export function stamp(field, stroke, x, z) {
  const { r, zone, op } = stroke, before = op === 'smooth' ? field.height.slice() : null;
  each(x - r, z - r, x + r, z + r, (index, px, pz) => {
    const d = Math.hypot(px - x, pz - z) / r;
    if (d >= 1) return;
    let weight = op === 'peak' ? (1 - d) ** 1.7 : (1 - d * d) ** 2;
    // Une zone tracée borne le pinceau.
    if (zone) {
      if (!insidePolygon(zone, px, pz)) return;
      weight *= smooth(edgeDistance(zone, px, pz) / .5);
    }
    change(field, stroke, index, weight, before);
  });
}

// Toute une zone d'un coup : `r` est la largeur du talus sur son pourtour.
function fill(field, stroke) {
  const { zone, r, op } = stroke, xs = zone.map(p => p[0]), zs = zone.map(p => p[1]), cells = [];
  let deepest = CELL;
  each(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), (index, x, z) => {
    if (!insidePolygon(zone, x, z)) return;
    const d = edgeDistance(zone, x, z);
    deepest = Math.max(deepest, d);
    cells.push([index, d]);
  });
  const before = op === 'smooth' ? field.height.slice() : null;
  for (const [index, d] of cells) change(field, stroke, index, op === 'peak' ? (d / deepest) ** 1.5 : smooth(d / r), before);
}

// Points du tracé réguliers : un coup tous les demi-rayons, quelle que soit la vitesse de la souris.
export const spacing = r => Math.max(CELL, r * .5);

export function applyStroke(field, stroke) {
  if (stroke.op === 'water') {
    const [x, z] = stroke.p[0];
    field.water.push({ x, z, level: stroke.h ?? 0, ice: !!stroke.ice, look: stroke.look, set: stroke.set });
  } else if (stroke.fill) fill(field, stroke);
  else for (const [x, z] of stroke.p) stamp(field, stroke, x, z);
  return field;
}

export const buildField = strokes => (strokes ?? []).reduce(applyStroke, createField());
