// Eau du terrain : où tient-elle, jusqu'à quelle hauteur ? Et les lacs tout prêts, faits des mêmes gestes
// que le pinceau. Module pur : les hauteurs sont lues case par case dans la grille du sol.

export const WATER_LIMIT = 12;
export const MIRRORS = 2; // rendus de reflet au plus ; les autres eaux les relisent
export const POND_MARGIN = .04; // m sous le bord le plus bas
const MIN_DEPTH = .06;

// Réglages propres à chaque eau : [valeur de départ, mini, maxi, pas].
export const WATER_FIELDS = {
  waveSpeed: [1, 0, 3, .05], ripple: [.5, 0, 2, .05], waveSize: [1, .3, 3, .05], windAngle: [30, 0, 360, 5], swell: [1, 0, 3, .05],
  reflection: [.7, 0, 1, .05], clarity: [.5, 0, 1, .05], glitter: [.6, 0, 2, .05], shoreIce: [.12, 0, 1, .05], snow: [0, 0, 1, .05], rocks: [0, 0, 40, 1]
};
export function cleanWaterSet(value) {
  const clean = {};
  for (const [key, [, min, max]] of Object.entries(WATER_FIELDS)) {
    if (Number.isFinite(value?.[key])) clean[key] = Math.max(min, Math.min(max, value[key]));
  }
  if (typeof value?.moving === 'boolean') clean.moving = value.moving;
  if (/^#[0-9a-f]{6}$/i.test(value?.color ?? '')) clean.color = value.color.toLowerCase();
  return Object.keys(clean).length ? clean : null;
}

// Tas binaire de [hauteur, case].
function push(heap, item) {
  let i = heap.push(item) - 1;
  for (let p; i && heap[p = (i - 1) >> 1][0] > item[0]; i = p) heap[i] = heap[p];
  heap[i] = item;
}
function pop(heap) {
  const top = heap[0], last = heap.pop();
  if (heap.length) {
    let i = 0;
    for (let c; (c = 2 * i + 1) < heap.length; i = c) {
      if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
      if (heap[c][0] >= last[0]) break;
      heap[i] = heap[c];
    }
    heap[i] = last;
  }
  return top;
}

const around = (index, side) => [index - 1, index + 1, index - side, index + side];
const onEdge = (index, side) => { const i = index % side, j = (index - i) / side; return i <= 0 || j <= 0 || i >= side - 1 || j >= side - 1; };

// Cases reliées à `seed` sous le niveau donné.
function wet(heightOf, side, seed, level) {
  const cells = new Set();
  if (!(heightOf(seed) < level)) return cells;
  const queue = [seed];
  cells.add(seed);
  while (queue.length) {
    const index = queue.pop();
    if (onEdge(index, side)) continue;
    for (const next of around(index, side)) {
      if (!cells.has(next) && heightOf(next) < level) { cells.add(next); queue.push(next); }
    }
  }
  return cells;
}

// Creux autour d'une case : hauteur de débordement, point le plus profond. null s'il n'y a pas de creux.
// `cap` : hauteur au-delà de laquelle le débordement exact n'importe plus (évite de parcourir tout le sol).
// `open` : case de sol resté tel quel. L'eau ne s'y étale pas : le niveau se tient sous le plus bas
// terrain naturel qui borde le creux, sinon une mare noierait les moindres ondulations alentour.
export function findBasin(heightOf, side, seed, { cap = Infinity, open = () => false } = {}) {
  const heap = [[heightOf(seed), seed]], seen = new Set([seed]);
  let spill = -Infinity;
  while (heap.length) {
    const [height, index] = pop(heap);
    spill = Math.max(spill, height);
    if (spill >= cap || onEdge(index, side)) break;
    for (const next of around(index, side)) if (!seen.has(next)) { seen.add(next); push(heap, [heightOf(next), next]); }
  }
  let cells = wet(heightOf, side, seed, spill - POND_MARGIN);
  for (;;) {
    let low = Infinity;
    for (const index of cells) if (open(index)) low = Math.min(low, heightOf(index));
    if (low === Infinity) break;
    spill = low - .01 + POND_MARGIN;
    cells = wet(heightOf, side, seed, spill - POND_MARGIN);
  }
  let deepest = seed;
  for (const index of cells) if (heightOf(index) < heightOf(deepest)) deepest = index;
  const depth = spill - POND_MARGIN - heightOf(deepest);
  return depth >= MIN_DEPTH && cells.has(seed) ? { spill, deepest, depth, cells } : null;
}

// Hauteur d'eau pour un remplissage de 0 à 1.
export const fillLevel = (basin, ratio) => basin.spill - POND_MARGIN - basin.depth * (1 - Math.max(.15, Math.min(1, ratio)));

// Étendue réellement mouillée d'une eau enregistrée : le relief a pu changer depuis, elle ne déborde jamais.
export function waterBody(heightOf, side, seed, level, open) {
  const basin = findBasin(heightOf, side, seed, { cap: level + POND_MARGIN, open });
  if (!basin) return null;
  const top = Math.min(level, basin.spill - POND_MARGIN), cells = wet(heightOf, side, seed, top);
  return cells.size ? { level: top, cells } : null;
}

export const LAKES = {
  pool: { label: 'Mare' },
  pond: { label: 'Étang' },
  rocks: { label: 'Lac rocheux' },
  frozen: { label: 'Lac gelé', ice: true }
};

const round = v => Math.round(v * 100) / 100;
const around01 = (cx, cz, distance, count, turn = 0) => Array.from({ length: count }, (_, i) => {
  const a = i / count * Math.PI * 2 + turn, wobble = 1 + .22 * Math.sin(i * 2.7 + turn * 3);
  return [round(cx + Math.cos(a) * distance * wobble), round(cz + Math.sin(a) * distance * wobble)];
});

// Gestes qui sculptent un lac de rayon r autour de (x, z) ; l'eau est versée ensuite.
export function lakeStrokes(id, x, z, r) {
  const centre = [[round(x), round(z)]];
  const bowl = (paint, depth) => [
    { op: 'lower', r, f: depth, p: centre, paint },
    ...around01(x, z, r * .5, 5, .4).map(point => ({ op: 'lower', r: r * .6, f: depth * .4, p: [point], paint }))
  ];
  const ring = (op, distance, width, f, paint, turn, count = 16) => ({ op, r: round(width), f, p: around01(x, z, distance, count, turn), paint });
  if (id === 'pool') return bowl('mud', .7);
  if (id === 'rocks') return [...bowl('rock', 1.2), ring('raise', r * 1.15, r * .45, .75, 'rock', 0), ring('rough', r * 1.15, r * .4, .5, 'rock', .2)];
  return [...bowl('soil', .9), ring('drygrass', r * 1.02, r * .42, .25, undefined, .1, 36)];
}
