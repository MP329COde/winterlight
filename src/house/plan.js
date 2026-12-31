// Plan d'une « maison sur mesure » : volumes, toits, ouvertures, guirlandes et détails, en mètres.
// Module pur (ni DOM ni three) : lu par la validation des scènes, le rendu, l'atelier et les IA.
// Repère de la maison : façade avant vers +z, x vers la droite, sol à y = 0.
import { cleanInterior } from './interior-plan.js';
import { CURVED_ROOFS, curveRise } from './roofs.js';
import { EXTRA_FEATURES, EXTRA_KINDS, ROOF_MOUNTED } from './feature-catalog.js';
import { WINDOW_SHAPES, WINDOW_SHAPE_LABELS, cleanWindowOptions } from '../window-catalog.js';

export const FACES = ['front', 'right', 'back', 'left'];
export const FACE_LABELS = { front: 'Avant', right: 'Droite', back: 'Arrière', left: 'Gauche' };
export const ROOF_TYPES = ['gable', 'hip', 'gambrel', 'shed', 'flat', 'mansard', 'stepped', 'butterfly', 'pagoda', 'crenel', 'spire', 'dome', 'onion'];
export const ROOF_LABELS = { gable: 'Deux pans', hip: 'Quatre pans', gambrel: 'Brisé (grange)', shed: 'Appentis', flat: 'Toit plat',
  mansard: 'Mansarde', stepped: 'Pignons à redans', butterfly: 'Papillon', pagoda: 'Pagode', crenel: 'Créneaux', spire: 'Flèche', dome: 'Coupole', onion: 'Bulbe' };
// Matière : [texture photographique, teinte par défaut, se teint-elle à la couleur exacte].
export const WALL_FINISHES = {
  render: { label: 'Enduit', pbr: 'render', color: '#e8d3b0' },
  plaster: { label: 'Plâtre lisse', pbr: 'plaster', color: '#e9e4d8' },
  paint: { label: 'Peinture', pbr: 'enamel', color: '#9b2f2a', dyed: true },
  siding: { label: 'Bardage à clins', pbr: 'siding', color: '#8e2a22', dyed: true },
  planks: { label: 'Planches', pbr: 'planks', color: '#8a5a38', dyed: true },
  logs: { label: 'Rondins', pbr: 'bark', color: '#6b4a33', dyed: true },
  brick: { label: 'Brique', pbr: 'brick', color: '#ffffff' },
  stone: { label: 'Pierre', pbr: 'stone', color: '#ffffff' },
  ashlar: { label: 'Pierre de taille', pbr: 'ashlar', color: '#ffffff' },
  drystone: { label: 'Pierre sèche', pbr: 'drystone', color: '#ffffff' },
  timbered: { label: 'Colombages', pbr: 'render', color: '#efe3c8' },
  timber: { label: 'Bois brut', pbr: 'timber', color: '#8a6a52', dyed: true }
};
export const ROOF_FINISHES = {
  slate: { label: 'Ardoise', pbr: 'slate', color: '#ffffff' },
  tile: { label: 'Tuiles', pbr: 'tile', color: '#ffffff' },
  planks: { label: 'Bardeaux de bois', pbr: 'planks', color: '#c8b49a' },
  thatch: { label: 'Chaume', pbr: 'thatch', color: '#ffffff' },
  metal: { label: 'Métal peint', pbr: 'enamel', color: '#3b4a55', dyed: true }
};
export const OPENING_KINDS = ['window', 'bay', 'door', 'garage'];
export const OPENING_LABELS = { window: 'Fenêtre', bay: 'Baie vitrée', door: 'Porte', garage: 'Porte de garage' };
export { WINDOW_SHAPES, WINDOW_SHAPE_LABELS };
export const WINDOW_DECOR = ['none', 'wreath', 'garland', 'lights', 'candles', 'flakes'];
export const WINDOW_DECOR_LABELS = { none: 'Aucun', wreath: 'Couronne', garland: 'Guirlande de sapin', lights: 'Ampoules', candles: 'Bougies', flakes: 'Flocons' };
export const GARLAND_COLORS = ['warm', 'multicolor', 'cold', 'candy'];
export const GARLAND_COLOR_LABELS = { warm: 'Blanc chaud', multicolor: 'Multicolore', cold: 'Blanc froid', candy: 'Rouge et blanc' };
export const FEATURE_KINDS = ['chimney', 'porch', 'balcony', 'dormer', 'bow', 'terrace', ...EXTRA_KINDS];
export const FEATURE_LABELS = { chimney: 'Cheminée', porch: 'Auvent', balcony: 'Balcon', dormer: 'Lucarne', bow: 'Bow-window', terrace: 'Terrasse',
  ...Object.fromEntries(EXTRA_KINDS.map(kind => [kind, EXTRA_FEATURES[kind].label])) };

// Assez grand pour un immeuble, un hôtel ou une gare, pas seulement pour une maison.
export const LIMITS = { blocks: 10, openings: 320, garlands: 40, features: 40, points: 24, floors: 10, width: 40, depth: 30, height: 32 };

const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[a-z0-9-]{1,32}$/;
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const round = v => Math.round(v * 100) / 100 || 0;
export const clamp = (v, min, max, fallback) => Number.isFinite(v) ? round(Math.max(min, Math.min(max, v))) : fallback;
// Épaisseurs de menuiserie : au millimètre.
const fine = (v, fallback) => Number.isFinite(v) ? Math.round(Math.max(.02, Math.min(.2, v)) * 1000) / 1000 : fallback;
const pick = (v, list, fallback) => list.includes(v) ? v : fallback;
const color = (v, fallback) => typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : fallback;
const flag = (v, fallback) => typeof v === 'boolean' ? v : fallback;

export function freeId(prefix, list) {
  const used = new Set(list.map(item => item.id));
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

function uniqueIds(prefix, list) {
  const used = new Set();
  return list.map((item, i) => {
    let id = typeof item.id === 'string' && ID.test(item.id) && !used.has(item.id) ? item.id : `${prefix}${i + 1}`;
    while (used.has(id)) id += 'b';
    used.add(id);
    return { ...item, id };
  });
}

function cleanBlock(input) {
  const b = plain(input) ? input : {};
  const wallFinish = pick(b.wall?.finish, Object.keys(WALL_FINISHES), 'render');
  const roofFinish = pick(b.roof?.finish, Object.keys(ROOF_FINISHES), 'slate');
  const floors = Math.round(clamp(b.floors, 1, LIMITS.floors, 1));
  return {
    id: b.id,
    x: clamp(b.x, -40, 40, 0), z: clamp(b.z, -40, 40, 0),
    width: clamp(b.width, 1.5, LIMITS.width, 5), depth: clamp(b.depth, 1.5, LIMITS.depth, 4),
    floors, height: clamp(b.height, 1, LIMITS.height, round(floors * 1.45 + .2)),
    wall: { finish: wallFinish, color: color(b.wall?.color, WALL_FINISHES[wallFinish].color) },
    roof: {
      type: pick(b.roof?.type, ROOF_TYPES, 'gable'), axis: pick(b.roof?.axis, ['x', 'z'], 'x'),
      pitch: clamp(b.roof?.pitch, 8, 68, 38), overhang: clamp(b.roof?.overhang, 0, 1.2, .3),
      finish: roofFinish, color: color(b.roof?.color, ROOF_FINISHES[roofFinish].color),
      snowCatch: clamp(b.roof?.snowCatch, 0, 1.5, 1), textureScale: clamp(b.roof?.textureScale, .5, 2.5, 1)
    }
  };
}

function cleanOpening(input, blocks) {
  if (!plain(input) || !OPENING_KINDS.includes(input.kind)) return null;
  const block = blocks.find(b => b.id === input.block) ?? blocks[0];
  const face = pick(input.face, FACES, 'front');
  const kind = input.kind;
  const size = { window: [.8, 1], bay: [2, 2], door: [1, 2.1], garage: [2.4, 2.1] }[kind];
  const out = {
    id: input.id, kind, block: block.id, face,
    x: clamp(input.x, -20, 20, 0), y: clamp(input.y, 0, LIMITS.height, kind === 'window' ? .8 : 0),
    width: clamp(input.width, .3, LIMITS.width, size[0]), height: clamp(input.height, .3, 12, size[1]),
    frame: color(input.frame, '#f2ead8')
  };
  if (kind === 'window') Object.assign(out, {
    shape: pick(input.shape, WINDOW_SHAPES, 'classic'), decor: pick(input.decor, WINDOW_DECOR, 'none'),
    shutters: flag(input.shutters, false), shutterColor: color(input.shutterColor, '#2f5d46'),
    curtains: flag(input.curtains, false), sill: flag(input.sill, true), lit: flag(input.lit, true),
    ...cleanWindowOptions(input), frameWidth: fine(input.frameWidth, .055)
  });
  if (kind === 'bay') Object.assign(out, { cols: Math.round(clamp(input.cols, 1, 40, 3)), rows: Math.round(clamp(input.rows, 1, 5, 1)), lit: flag(input.lit, true) });
  if (kind === 'bay') Object.assign(out, (({ opening, open, direction, material, glassType, tintColor, frameDepth }) =>
    ({ opening, open, direction, material, glassType, tintColor, frameDepth }))(cleanWindowOptions(input)), { frameWidth: fine(input.frameWidth, .065) });
  if (kind === 'door') Object.assign(out, { color: color(input.color, '#7d1f24'), wreath: flag(input.wreath, true), garland: flag(input.garland, false), open: flag(input.open, false) });
  if (kind === 'garage') out.color = color(input.color, '#4a3628');
  return out;
}

// Guirlande libre tracée sur une façade : points [x depuis le centre de la façade, y depuis le sol].
function cleanGarland(input, blocks) {
  if (!plain(input)) return null;
  const block = blocks.find(b => b.id === input.block) ?? blocks[0];
  const points = (Array.isArray(input.points) ? input.points : []).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .slice(0, LIMITS.points).map(p => [clamp(p[0], -22, 22, 0), clamp(p[1], 0, LIMITS.height + 6, 0)]);
  if (points.length < 2) return null;
  return { id: input.id, block: block.id, face: pick(input.face, FACES, 'front'), points,
    colors: pick(input.colors, GARLAND_COLORS, 'warm'), sag: clamp(input.sag, 0, 1, .15), greenery: flag(input.greenery, true) };
}

function cleanFeature(input, blocks) {
  if (!plain(input) || !FEATURE_KINDS.includes(input.kind)) return null;
  const block = blocks.find(b => b.id === input.block) ?? blocks[0];
  const kind = input.kind;
  const extra = EXTRA_FEATURES[kind];
  const size = extra?.size ?? { chimney: [.45, .45, 1], porch: [2, 1, 2.35], balcony: [2.4, .8, 1.6], dormer: [.9, .8, .8], bow: [2.2, .6, 1.8], terrace: [4, 2.2, .3] }[kind];
  const onRoof = ROOF_MOUNTED.includes(kind);
  return {
    ...(extra?.color ? { color: color(input.color, extra.color) } : {}),
    ...(extra?.text !== undefined ? { text: typeof input.text === 'string' ? input.text.slice(0, 24) : extra.text } : {}),
    id: input.id, kind, block: block.id, face: pick(input.face, FACES, 'front'),
    // Cheminée : x et z sur le toit, en fraction des demi-côtés ; les autres : x le long de la façade, en mètres.
    x: onRoof ? clamp(input.x, -.9, .9, kind === 'chimney' ? .5 : 0) : clamp(input.x, -20, 20, 0),
    z: onRoof ? clamp(input.z, -.9, .9, kind === 'chimney' ? -.3 : 0) : 0,
    y: clamp(input.y, 0, LIMITS.height, extra?.y ?? (kind === 'balcony' ? 1.6 : kind === 'porch' ? 2.35 : kind === 'bow' ? .4 : 0)),
    width: clamp(input.width, extra ? .15 : .3, LIMITS.width, size[0]), depth: clamp(input.depth, .2, kind === 'terrace' ? 8 : 3, size[1]), height: clamp(input.height, .1, kind === 'tower' ? 16 : kind === 'mill' ? 14 : extra ? 9 : 6, size[2])
  };
}

const EDGES = ['eaves', 'gables', 'frames'];

export function cleanPlan(input) {
  const source = plain(input) ? input : {};
  let blocks = (Array.isArray(source.blocks) ? source.blocks : []).filter(plain).slice(0, LIMITS.blocks).map(cleanBlock);
  if (!blocks.length) blocks = [cleanBlock({})];
  blocks = uniqueIds('v', blocks);
  const list = (value, max, clean, prefix) => uniqueIds(prefix, (Array.isArray(value) ? value : []).slice(0, max).map(item => clean(item, blocks)).filter(Boolean));
  const decor = plain(source.decor) ? source.decor : {};
  return {
    version: 1,
    name: typeof source.name === 'string' ? source.name.trim().slice(0, 60) : '',
    trim: color(source.trim, '#6a4a34'),
    base: { height: clamp(source.base?.height, 0, 2, .3), finish: pick(source.base?.finish, Object.keys(WALL_FINISHES), 'stone'),
      color: color(source.base?.color, '#ffffff') },
    snow: clamp(source.snow, 0, 1, .8),
    lit: flag(source.lit, true),
    glow: clamp(source.glow, 0, 3, 1),
    blocks,
    interior: cleanInterior(source.interior, blocks),
    openings: list(source.openings, LIMITS.openings, cleanOpening, 'o'),
    garlands: list(source.garlands, LIMITS.garlands, cleanGarland, 'g'),
    features: list(source.features, LIMITS.features, cleanFeature, 'f'),
    decor: {
      ...Object.fromEntries(EDGES.map(key => [key, flag(decor[key], false)])),
      icicles: flag(decor.icicles, false), cornice: flag(decor.cornice, false), quoins: flag(decor.quoins, false), drifts: flag(decor.drifts, true), smoke: flag(decor.smoke, true),
      colors: pick(decor.colors, GARLAND_COLORS, 'warm')
    }
  };
}

export const faceWidth = (block, face) => face === 'front' || face === 'back' ? block.width : block.depth;

// Montée du toit au-dessus des murs : portée = côté perpendiculaire au faîte.
export function roofRise(block) {
  const { type, pitch, axis } = block.roof;
  if (type === 'flat' || type === 'crenel') return 0;
  if (CURVED_ROOFS.includes(type)) return round(curveRise(block));
  const span = axis === 'x' ? block.depth : block.width;
  const slope = Math.tan(pitch * Math.PI / 180);
  const share = { shed: 1, butterfly: .6, mansard: 1.25, pagoda: 1.2 }[type];
  return round(share ? span * slope * .5 * share : span / 2 * slope);
}

// Haut d'une façade : points [x, y] de gauche à droite (vue de l'extérieur), au-dessus des coins.
// Une façade sous un pignon suit le toit ; les autres s'arrêtent à la hauteur des murs.
export function facadeTop(block, face) {
  const w = faceWidth(block, face) / 2, h = block.height, rise = roofRise(block);
  const { type, axis } = block.roof;
  // Faîte selon x : les pignons sont à gauche et à droite ; selon z : à l'avant et à l'arrière.
  const gable = axis === 'x' ? face === 'left' || face === 'right' : face === 'front' || face === 'back';
  if (type === 'gable' && gable) return [[-w, h], [0, h + rise], [w, h]];
  if (type === 'butterfly') return gable ? [[-w, h + rise], [0, h], [w, h + rise]] : [[-w, h + rise], [w, h + rise]];
  // Redans : des marches qui dépassent les deux pans, jusqu'à un petit sommet plat.
  if (type === 'stepped' && gable) {
    const step = w / 4.5, left = [0, 1, 2, 3].flatMap(i => [[-w + i * step, h + rise * (i + 1) / 4 + .22], [-w + (i + 1) * step, h + rise * (i + 1) / 4 + .22]]);
    const crest = [[-step / 2, h + rise + .5], [step / 2, h + rise + .5]];
    return [...left, ...crest, ...[...left].reverse().map(([x, y]) => [-x, y])];
  }
  if (type === 'gambrel' && gable) return [[-w, h], [-w * .62, h + rise * .68], [0, h + rise], [w * .62, h + rise * .68], [w, h]];
  if (type === 'shed') {
    // Le côté haut est à l'arrière (faîte selon x) ou à gauche (faîte selon z).
    if (axis === 'x') {
      if (face === 'back') return [[-w, h + rise], [w, h + rise]];
      if (face === 'right') return [[-w, h], [w, h + rise]];
      if (face === 'left') return [[-w, h + rise], [w, h]];
    } else {
      if (face === 'left') return [[-w, h + rise], [w, h + rise]];
      if (face === 'front') return [[-w, h + rise], [w, h]];
      if (face === 'back') return [[-w, h], [w, h + rise]];
    }
  }
  return [[-w, h], [w, h]];
}

export function topAt(block, face, x) {
  const line = facadeTop(block, face);
  if (x <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1], [x1, y1] = line[i];
    if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0 || 1);
  }
  return line.at(-1)[1];
}

// Garde l'ouverture dans sa façade (sous le toit), sans changer le plan d'origine.
export function fitOpening(opening, block) {
  const out = { ...opening };
  const half = faceWidth(block, out.face) / 2;
  out.width = round(Math.min(out.width, half * 2 - .1));
  out.x = round(Math.max(-half + out.width / 2 + .03, Math.min(half - out.width / 2 - .03, out.x)));
  const roof = () => Math.min(topAt(block, out.face, out.x - out.width / 2), topAt(block, out.face, out.x + out.width / 2));
  out.height = round(Math.max(.3, Math.min(out.height, roof() - .08)));
  out.y = round(Math.max(0, Math.min(out.y, roof() - out.height - .06)));
  if (out.kind === 'door' || out.kind === 'garage') out.y = 0;
  return out;
}

// Répartit des fenêtres régulières sur une façade et un étage ; renvoie les nouvelles ouvertures.
export function spreadWindows(block, face, floor, { count, width = .75, height = .95, door = false, ...style } = {}) {
  const span = faceWidth(block, face), level = block.height / block.floors;
  const n = Math.max(1, count ?? Math.floor((span - .4) / (width + .55)));
  const cell = (span - .3) / n, w = Math.min(width, cell - .2);
  if (w < .3) return [];
  const y = round(floor * level + Math.max(.35, (level - height) * .55));
  const out = [];
  for (let i = 0; i < n; i++) out.push({ kind: 'window', block: block.id, face, x: round(-(span - .3) / 2 + cell * (i + .5)), y,
    width: round(w), height: round(Math.min(height, level - .4)), ...style });
  if (!door || floor) return out;
  // Au rez-de-chaussée, la porte prend la travée du milieu.
  const middle = Math.floor(n / 2);
  out[middle] = { kind: 'door', block: block.id, face, x: n % 2 ? out[middle].x : 0, y: 0, width: round(Math.min(1, span - .3)), height: round(Math.min(2.1, level - .2)) };
  return n % 2 ? out : out.filter((item, i) => i === middle || Math.abs(item.x) > (out[middle].width + item.width) / 2);
}

// Modèles de baies vitrées : largeur en mètres, ou toute la façade (« full »).
export const BAY_MODELS = {
  sliding: { label: 'Coulissante', width: 2.8, height: 2.25, y: 0, cols: 3, rows: 1, frame: '#1d1f24', opening: 'sliding', material: 'aluminium', glassType: 'double' },
  panorama: { label: 'Panoramique', width: 3.8, height: 2.1, y: .2, cols: 1, rows: 1, frame: '#1d1f24' },
  atelier: { label: 'Verrière d’atelier', width: 3, height: 2.4, y: 0, cols: 5, rows: 3, frame: '#1d1f24' },
  french: { label: 'Portes-fenêtres', width: 2.4, height: 2.3, y: 0, cols: 4, rows: 4, frame: '#f2ead8' },
  folding: { label: 'Accordéon', width: 3.2, height: 2.25, y: 0, cols: 1, rows: 1, frame: '#1d1f24', opening: 'folding', material: 'aluminium', glassType: 'double' },
  shopfront: { label: 'Vitrine', width: 3, height: 1.9, y: .45, cols: 3, rows: 1, frame: '#2f5d46' },
  ribbon: { label: 'Bandeau', width: 5, height: .9, y: 1.1, cols: 6, rows: 1, frame: '#2a2e33' }
};

export const FACADE_STYLES = {
  classic: 'Fenêtres classiques', shutters: 'Fenêtres à volets', bays: 'Grandes baies', glass: 'Tout vitré', atelier: 'Verrière', shop: 'Vitrine en bas'
};

// Ouvertures d'une façade entière dans un style donné, étage par étage. La porte d'entrée est gardée en façade.
export function styleFacade(block, face, style, { door = face === 'front' } = {}) {
  const level = block.height / block.floors, span = faceWidth(block, face), out = [];
  for (let floor = 0; floor < block.floors; floor++) {
    const base = floor * level, entry = door && !floor;
    const windows = extra => spreadWindows(block, face, floor, { door: entry, width: Math.min(1.1, level * .38), height: Math.min(1.5, level * .5), ...extra });
    if (style === 'classic') out.push(...windows({}));
    else if (style === 'shutters') out.push(...windows({ shutters: true }));
    else if (style === 'shop' && floor) out.push(...windows({}));
    else {
      const model = BAY_MODELS[style === 'atelier' ? 'atelier' : style === 'shop' ? 'shopfront' : 'sliding'];
      const y = round(base + (style === 'glass' ? .08 : floor ? .1 : model.y));
      const height = round(Math.min(style === 'glass' ? level - .18 : model.height, level - .2 - (style === 'shop' ? model.y : 0)));
      const bay = (x, width) => ({ kind: 'bay', block: block.id, face, x: round(x), y, width: round(width), height,
        cols: Math.max(1, Math.round(width / (style === 'atelier' ? .55 : style === 'glass' ? .9 : 1))), rows: style === 'atelier' ? 3 : 1,
        frame: style === 'shop' ? model.frame : '#1d1f24' });
      // La porte prend le milieu : deux baies de part et d'autre si la façade le permet.
      const doorWidth = Math.min(1.1, span * .3), side = (span - doorWidth - .7) / 2;
      if (!entry) out.push(bay(0, span - .45));
      else if (side >= .8) out.push(bay(-(doorWidth / 2 + .15 + side / 2), side), bay(doorWidth / 2 + .15 + side / 2, side),
        { kind: 'door', block: block.id, face, x: 0, y: 0, width: round(doorWidth), height: round(Math.min(2.2, level - .2)) });
      else out.push({ kind: 'door', block: block.id, face, x: 0, y: 0, width: round(Math.min(1.1, span - .3)), height: round(Math.min(2.2, level - .2)) });
    }
  }
  return out;
}
