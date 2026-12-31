import { cleanProgram, programLevel } from './blink-program.js';

// Fil d'une guirlande passant point par point, et rythmes de clignotement. Sans rendu : testable seul.
export const MAX_POINTS = 64;
export const BLINKS = ['scene', 'steady', 'blink', 'alternate', 'chase', 'wave', 'jump', 'sparkle', 'breathe', 'flicker', 'comet', 'ripple', 'program'];
export const SEGMENT_SHAPES = ['swag', 'straight', 'arc', 'wave', 'zigzag', 'spiral', 'scallop', 'icicles', 'curtain'];
export const SEGMENT_COLORS = ['warm', 'multicolor', 'cold', 'candy', 'custom'];
export const BULB_SHAPES = ['mini', 'globe', 'star', 'icicle', 'retro', 'candle', 'pearl', 'snowflake', 'heart', 'lantern', 'bell', 'pinecone'];
export const FOLIAGE_SPECIES = ['fir', 'spruce', 'pine', 'cedar', 'mixed', 'holly', 'ivy', 'mistletoe', 'eucalyptus', 'olive', 'laurel', 'magnolia', 'boxwood'];
export const GARLAND_DECOR = ['baubles', 'bows', 'ribbon', 'pinecones', 'berries', 'oranges', 'cinnamon', 'bells', 'stars', 'snowflakes', 'candycanes', 'gingerbread', 'poinsettias', 'pearls'];
export const WIRE_STYLES = ['single', 'twisted', 'rope', 'none'];
export const MAX_PALETTE = 12;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
export const cleanPalette = v => Array.isArray(v) && v.length <= MAX_PALETTE && v.every(c => typeof c === 'string' && HEX_COLOR.test(c)) ? v.map(c => c.toLowerCase()) : undefined;
export const cleanSet = (v, values) => Array.isArray(v) && v.every(item => values.includes(item)) ? values.filter(item => v.includes(item)) : undefined;

// Points du fil : entre deux points d'accroche, des festons d'environ 1,2 m qui retombent de « sag ».
export function wirePoints(anchors, sag = 0) {
  const out = [anchors[0]];
  for (let i = 1; i < anchors.length; i++) {
    const from = anchors[i - 1], to = anchors[i];
    const length = Math.hypot(...to.map((v, k) => v - from[k]));
    const steep = Math.abs(to[1] - from[1]) > length * .7;
    const swags = steep ? 1 : Math.max(1, Math.round(length / 1.2));
    const drop = steep ? 0 : Math.min(sag, length / swags * .3);
    const steps = drop ? swags * 8 : Math.max(2, Math.ceil(length / .4));
    for (let s = 1; s <= steps; s++) {
      const u = s / steps, local = s === steps ? 1 : (u * swags) % 1;
      out.push(from.map((v, k) => v + (to[k] - v) * u - (k === 1 ? drop * 4 * local * (1 - local) : 0)));
    }
  }
  return out;
}

// Corde tendue par-dessus un relief : lifts[i] = hauteur minimale à franchir au i-ème pas (0 = rien).
// Renvoie les appuis [pas, hauteur] entre les deux extrémités, au plus « limit », les plus saillants d'abord.
export function tautPoints(lifts, limit = 6) {
  const last = lifts.length - 1, hull = [];
  lifts.forEach((lift, i) => {
    const p = [i, i === 0 || i === last ? 0 : Math.max(0, lift)];
    while (hull.length > 1) {
      const [a, b] = hull.slice(-2);
      if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < -1e-9) break;
      hull.pop();
    }
    hull.push(p);
  });
  // Retire les appuis presque alignés avec leurs voisins, puis ceux en trop.
  const bend = i => { const [a, b, c] = hull.slice(i - 1, i + 2); return b[1] - (a[1] + (c[1] - a[1]) * (b[0] - a[0]) / (c[0] - a[0])); };
  for (;;) {
    let weak = -1, least = Infinity;
    for (let i = 1; i < hull.length - 1; i++) { const v = bend(i); if (v < least) { least = v; weak = i; } }
    if (weak < 0 || (least > .015 && hull.length - 2 <= limit)) break;
    hull.splice(weak, 1);
  }
  return hull.slice(1, -1);
}

// Éclat (0..1,4) de l'ampoule n° index à l'instant donné.
export function blinkLevel(mode, time, index, speed = 1, program = null) {
  if (mode === 'program') return programLevel(program, time, index, speed);
  const t = time * speed;
  if (mode === 'blink') return t % 1.2 < .7 ? 1.25 : .08;
  if (mode === 'alternate') return (index + Math.floor(t * 1.4)) % 2 ? .08 : 1.25;
  if (mode === 'chase') return ((index - Math.floor(t * 8)) % 4 + 4) % 4 === 0 ? 1.4 : .15;
  if (mode === 'wave') return .2 + 1.1 * Math.sin(index * .35 - t * 3) ** 2;
  // « jump » : la lumière saute par paquets de cinq ampoules, dans le désordre.
  if (mode === 'jump') return Math.floor(index / 5) % 6 === [0, 3, 1, 4, 2, 5][((Math.floor(t * 2.6) % 6) + 6) % 6] ? 1.4 : .1;
  if (mode === 'sparkle') { const beat = Math.floor(t * 5 + hash(index)), v = hash(index * 3.1 + beat * 7.7); return v > .82 ? 1.4 : .3 + .25 * v; }
  if (mode === 'breathe') return .3 + .85 * (.5 - .5 * Math.cos(t * 1.6)) ** 1.5;
  // « flicker » : flamme de bougie, chaque ampoule tremble à sa façon.
  if (mode === 'flicker') return .85 + .22 * Math.sin(t * 11 + index * 2.4) * Math.sin(t * 6.3 + index * 5.1) + .08 * Math.sin(t * 23 + index);
  // « comet » : une tête brillante et sa traîne parcourent la guirlande.
  if (mode === 'comet') { const behind = (((t * 14 - index) % 30) + 30) % 30; return .1 + 1.3 * Math.exp(-behind / 4); }
  // « ripple » : ondes qui partent du début de la guirlande, de plus en plus serrées.
  if (mode === 'ripple') return .15 + 1.15 * Math.max(0, Math.sin(Math.sqrt(index + 1) * 2.2 - t * 4)) ** 3;
  return 1;
}
const hash = n => { const v = Math.sin(n * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); };

// --- Réglages par segment ------------------------------------------------------------------------------------
// Un segment relie le point n au point n + 1. Un réglage absent reprend celui de la guirlande.
const RULES = {
  shape: v => SEGMENT_SHAPES.includes(v) ? v : undefined,
  colors: v => SEGMENT_COLORS.includes(v) ? v : undefined,
  blink: v => BLINKS.includes(v) ? v : undefined,
  program: cleanProgram,
  bulbColor: v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined,
  size: v => number(v, 0, 1.5), speed: v => number(v, .2, 4), density: v => number(v, 2, 20),
  greenery: v => typeof v === 'boolean' ? v : undefined,
  bulb: v => BULB_SHAPES.includes(v) ? v : undefined,
  bulbSize: v => number(v, .3, 3), glow: v => number(v, 0, 3), halo: v => number(v, 0, 3), lit: v => typeof v === 'boolean' ? v : undefined,
  palette: cleanPalette,
  foliage: v => FOLIAGE_SPECIES.includes(v) ? v : undefined,
  fullness: v => number(v, .2, 3), foliageSize: v => number(v, .4, 2.5), foliageTint: v => typeof v === 'string' && HEX_COLOR.test(v) ? v.toLowerCase() : undefined,
  frost: v => number(v, 0, 1),
  decor: v => cleanSet(v, GARLAND_DECOR), decorDensity: v => number(v, .2, 3), decorSize: v => number(v, .4, 2.5), decorColors: cleanPalette
};
const number = (v, min, max) => typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : undefined;

// Liste nettoyée, ou undefined si un réglage est inutilisable.
export function cleanSegments(list) {
  if (!Array.isArray(list) || list.length >= MAX_POINTS) return undefined;
  const out = [];
  for (const item of list) {
    if (item === null) { out.push({}); continue; }
    if (typeof item !== 'object' || Array.isArray(item)) return undefined;
    const clean = {};
    for (const [key, value] of Object.entries(item)) {
      const v = RULES[key]?.(value);
      if (v === undefined) return undefined;
      clean[key] = v;
    }
    out.push(clean);
  }
  return out;
}

const SEGMENT_INHERITED = ['bulb', 'bulbSize', 'glow', 'halo', 'lit', 'palette', 'foliage', 'fullness', 'foliageSize', 'foliageTint', 'frost', 'decor', 'decorDensity', 'decorSize', 'decorColors'];
export const segmentStyle = (params, index) => ({ shape: 'swag', size: params.sag, colors: params.colors, bulbColor: params.bulbColor,
  blink: params.blink, speed: params.speed, program: params.program, density: params.density, greenery: params.greenery,
  ...Object.fromEntries(SEGMENT_INHERITED.map(key => [key, params[key]])), ...(params.segments?.[index] ?? {}) });

// Un point ajouté ou retiré décale les réglages suivants : ils restent attachés à leur segment.
export function insertSegment(segments, index) { const out = [...segments]; while (out.length < index) out.push({}); out.splice(index, 0, { ...(segments[index - 1] ?? {}) }); return out; }
export function removeSegment(segments, point) { const out = [...segments]; out.splice(Math.max(0, point - 1), 1); return out; }

// Fil d'un segment : le trajet principal, puis les brins qui en pendent (stalactites, rideau).
export function segmentWire(from, to, { shape = 'swag', size = .25 } = {}) {
  if (shape === 'swag') return { main: wirePoints([from, to], size), strands: [] };
  const d = to.map((v, k) => v - from[k]), length = Math.hypot(...d) || 1e-6, at = u => from.map((v, k) => v + d[k] * u);
  if (shape === 'straight') return { main: [from, at(.5), to], strands: [] };
  // Deux directions perpendiculaires au segment : « haut » (up) et « côté » (side).
  const f = d.map(v => v / length), upright = Math.abs(f[1]) > .95, ref = upright ? [1, 0, 0] : [0, 1, 0], dot = ref.reduce((sum, v, k) => sum + v * f[k], 0);
  const raw = ref.map((v, k) => v - dot * f[k]), n = Math.hypot(...raw), up = raw.map(v => v / n);
  const side = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
  const move = (p, a, b = 0) => p.map((v, k) => v + up[k] * a + side[k] * b);
  const path = (steps, offset) => Array.from({ length: steps + 1 }, (_, i) => { const u = i / steps; return i === 0 ? from : i === steps ? to : move(at(u), ...offset(u)); });
  const waves = Math.max(1, Math.round(length / .6));
  if (shape === 'arc') return { main: path(24, u => [size * 4 * u * (1 - u)]), strands: [] };
  if (shape === 'wave') return { main: path(waves * 12, u => [size * .5 * Math.sin(u * waves * Math.PI * 2)]), strands: [] };
  if (shape === 'zigzag') return { main: path(waves * 2, u => [Math.round(u * waves * 2) % 2 ? -size : 0]), strands: [] };
  if (shape === 'scallop') { const n = Math.max(2, Math.round(length / .45)); return { main: path(n * 8, u => [-size * Math.abs(Math.sin(u * n * Math.PI))]), strands: [] }; }
  if (shape === 'spiral') { const turns = Math.max(2, Math.round(length / .28)), r = Math.max(.03, size * .4); return { main: path(turns * 14, u => { const a = u * turns * Math.PI * 2, k = Math.min(1, u * 12, (1 - u) * 12); return [Math.cos(a) * r * k, Math.sin(a) * r * k]; }), strands: [] }; }
  const gap = shape === 'curtain' ? .16 : .11, count = Math.min(80, Math.max(1, Math.round(length / gap)));
  const strands = Array.from({ length: count }, (_, i) => { const top = at((i + .5) / count), drop = Math.max(.05, size) * (shape === 'curtain' ? 2.2 : [1, .55, .8, .4, .7][i % 5]); return [top, [top[0], top[1] - drop, top[2]]]; });
  return { main: [from, at(.5), to], strands };
}
