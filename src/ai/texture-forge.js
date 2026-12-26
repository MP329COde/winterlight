// Textures dessinées de zéro, raccordables sans couture, à la teinte relevée sur la photo : bardage,
// planches, crépi, pierre, métal à joints debout, tuiles et neige. Aucune image embarquée. Module pur.
import { SKINS } from './texture-skins.js';
import { encodePng } from '../finishes.js';

export const SIZE = 512;
export const KINDS = ['boards', 'planks', 'floor', 'plaster', 'stone', 'metal', 'tiles', 'snow'];
const clamp = (value, min = 0, max = 255) => Math.min(max, Math.max(min, value));
const smooth = t => t * t * (3 - 2 * t);
const hash = (x, y, seed) => { const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return v - Math.floor(v); };

// Bruit périodique : la grille se répète, la texture se raccorde donc à elle-même.
export function noise(u, v, cellsX, cellsY, seed = 0) {
  const x = u * cellsX, y = v * cellsY, ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
  const at = (i, j) => hash(((i % cellsX) + cellsX) % cellsX, ((j % cellsY) + cellsY) % cellsY, seed);
  const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx, bottom = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
  return top * (1 - fy) + bottom * fy;
}
const layered = (u, v, x, y, seed) => noise(u, v, x, y, seed) * .55 + noise(u, v, x * 2, y * 2, seed + 1) * .3 + noise(u, v, x * 4, y * 4, seed + 2) * .15;

// Chaque matière rend { relief (0 à 1), tone (facteur de teinte) } au point (u, v) du motif.
function boards(u, v, count, seed) {
  const x = u * count, board = Math.floor(x), local = x - board, gap = Math.min(local, 1 - local);
  const shift = hash(board, 3, seed);
  const grain = layered(u, (v + shift) % 1, count * 9, 5, seed + board);
  const knot = Math.max(0, 1 - Math.hypot((local - .5) * 2.4, (((v + shift * 7) % 1) - .5) * 14)) * (hash(board, 9, seed) > .55 ? 1 : 0);
  const joint = gap < .035 ? smooth(gap / .035) : 1;
  return { relief: joint * (.8 + grain * .2), tone: (.82 + shift * .3) * (.86 + grain * .28) * (1 - knot * .45) * (.45 + .55 * joint) };
}
const PATTERNS = {
  boards: (u, v, n, s) => boards(u, v, n, s),
  planks: (u, v, n, s) => boards(v, u, n, s),
  plaster: (u, v, n, s) => { const rough = layered(u, v, 48, 48, s), patch = layered(u, v, 6, 6, s + 5); return { relief: rough, tone: .9 + rough * .16 + patch * .06 }; },
  stone: (u, v, n, s) => {
    const row = Math.floor(v * n), x = u * n * .6 + hash(row, 1, s), col = Math.floor(x), width = Math.ceil(n * .6);
    const edge = Math.min(Math.min(x - col, 1 - (x - col)) / .6, Math.min(v * n - row, 1 - (v * n - row))), mortar = edge < .09;
    const rough = layered(u, v, 24, 24, s);
    return { relief: mortar ? .1 : .6 + rough * .4, tone: mortar ? 1.25 : .75 + hash(((col % width) + width) % width, row, s) * .4 + rough * .2 };
  },
  metal: (u, v, n, s) => { const local = (u * n) % 1, seam = local < .05 || local > .95; return { relief: seam ? 1 : .2, tone: (seam ? 1.3 : .95) + layered(u, v, 4, 30, s) * .12 }; },
  tiles: (u, v, n, s) => {
    const row = Math.floor(v * n), x = u * n + (row % 2) * .5, col = Math.floor(x), fy = v * n - row, side = Math.min(x - col, 1 - (x - col));
    return { relief: side < .04 ? .1 : fy, tone: (.8 + hash(col % n, row, s) * .3) * (.65 + fy * .45) * (side < .04 ? .6 : 1) };
  },
  snow: (u, v, n, s) => { const drift = layered(u, v, 5, 5, s), grain = noise(u, v, 128, 128, s + 3); return { relief: drift * .8 + grain * .2, tone: .93 + drift * .09 + (grain > .93 ? .06 : 0) }; }
};

// Motif Material Maker, s'il y en a un pour cette matière : sa luminance ramenée à une moyenne de 1.
const decoded = new Map();
function skin(kind) {
  if (!SKINS[kind]) return null;
  if (!decoded.has(kind)) {
    const bytes = Uint8Array.from(atob(SKINS[kind]), c => c.charCodeAt(0)), mean = bytes.reduce((sum, v) => sum + v, 0) / bytes.length;
    decoded.set(kind, (u, v) => { const tone = bytes[(Math.floor(v * 256) % 256) * 256 + Math.floor(u * 256) % 256] / mean; return { relief: tone * .6, tone }; });
  }
  return decoded.get(kind);
}

// count : lames, assises ou joints visibles sur un motif. Renvoie les pixels RVB de la couleur et du relief.
export function forge(kind, color, { count = 8, seed = 1, size = SIZE } = {}) {
  const pattern = skin(kind === 'floor' ? 'planks' : kind) ?? PATTERNS[kind === 'floor' ? 'planks' : kind] ?? PATTERNS.plaster, rgb = [1, 3, 5].map(i => parseInt(String(color).slice(i, i + 2), 16) || 128);
  const pixels = new Uint8Array(size * size * 3), relief = new Float32Array(size * size), normal = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, at = pattern(x / size, y / size, count, seed);
    relief[i] = at.relief;
    for (let c = 0; c < 3; c++) pixels[i * 3 + c] = clamp(Math.round(rgb[c] * at.tone));
  }
  const strength = kind === 'snow' ? 1.5 : 3.5;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = (dx, dy) => relief[((y + dy + size) % size) * size + (x + dx + size) % size];
    const nx = (at(-1, 0) - at(1, 0)) * strength, ny = (at(0, 1) - at(0, -1)) * strength, length = Math.hypot(nx, ny, 1);
    normal.set([nx, ny, 1].map(n => Math.round((n / length * .5 + .5) * 255)), (y * size + x) * 3);
  }
  return { color: pixels, normal, size };
}
export function forgePng(kind, color, options) {
  const made = forge(kind, color, options);
  return { color: encodePng(made.color, made.size), normal: encodePng(made.normal, made.size) };
}

// Sens et pas des lames lus sur la photo (niveaux de gris) dans un cadre en pixels : les joints sont des
// lignes sombres répétées ; l'axe qui varie le plus donne leur direction, l'autocorrélation leur pas.
export function measureBoards({ data, width, height }, [x0, y0, x1, y1]) {
  [x0, y0, x1, y1] = [Math.max(1, Math.round(x0)), Math.max(1, Math.round(y0)), Math.min(width - 2, Math.round(x1)), Math.min(height - 2, Math.round(y1))];
  if (x1 - x0 < 16 || y1 - y0 < 16) return null;
  let across = 0, along = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * width + x; across += Math.abs(data[i + 1] - data[i - 1]); along += Math.abs(data[i + width] - data[i - width]); }
  const vertical = across > along;
  const length = vertical ? x1 - x0 : y1 - y0, other = vertical ? y1 - y0 : x1 - x0;
  const profile = Array.from({ length }, (_, a) => { let sum = 0; for (let b = 0; b < other; b++) sum += vertical ? data[(y0 + b) * width + x0 + a] : data[(y0 + a) * width + x0 + b]; return sum / other; });
  const mean = profile.reduce((s, v) => s + v, 0) / length, wave = profile.map(v => v - mean);
  const match = lag => wave.slice(lag).reduce((s, v, i) => s + v * wave[i], 0) / (length - lag);
  let pitch = null, best = 0;
  for (let lag = 4; lag <= Math.min(40, length / 2); lag++) { const score = match(lag); if (score > best && score >= match(lag - 1) && score >= match(lag + 1)) { best = score; pitch = lag; break; } }
  return { vertical, pitch };
}
