// Catalogue des fenêtres : formes, ouvertures, vitrages, menuiseries, divisions et modèles prêts à poser.
// Module pur (ni DOM ni three) : lu par le rendu (props-window.js), la validation des scènes et l'atelier Maison.

export const WINDOW_SHAPES = ['classic', 'georgian', 'arched', 'gothic', 'round', 'french', 'segmental', 'oval', 'octagon', 'hexagon', 'triangle', 'trapezoid'];
export const WINDOW_SHAPE_LABELS = { classic: 'Classique', georgian: 'Petits carreaux', arched: 'Plein cintre', gothic: 'Ogive', round: 'Œil-de-bœuf', french: 'Porte-fenêtre',
  segmental: 'Cintre surbaissé', oval: 'Ovale', octagon: 'Octogone', hexagon: 'Hexagone', triangle: 'Triangle', trapezoid: 'Trapèze' };

export const WINDOW_OPENINGS = ['fixed', 'casement', 'double', 'turntilt', 'hopper', 'awning', 'sliding', 'sash', 'pivot', 'louver', 'folding'];
export const WINDOW_OPENING_LABELS = { fixed: 'Fixe', casement: 'À un vantail', double: 'À deux vantaux', turntilt: 'Oscillo-battante', hopper: 'À soufflet',
  awning: 'À l’italienne', sliding: 'Coulissante', sash: 'À guillotine', pivot: 'Pivotante', louver: 'Jalousie', folding: 'Accordéon' };

export const GLASS_TYPES = ['clear', 'double', 'triple', 'antique', 'hammered', 'fluted', 'frosted', 'tinted', 'stained', 'mirror'];
export const GLASS_LABELS = { clear: 'Verre clair', double: 'Double vitrage', triple: 'Triple vitrage', antique: 'Verre ancien ondulé', hammered: 'Verre martelé',
  fluted: 'Verre cannelé', frosted: 'Verre dépoli', tinted: 'Verre teinté', stained: 'Vitrail coloré', mirror: 'Verre miroir' };

// colour : couleur propre de la matière ; sans elle, la menuiserie prend la couleur choisie.
export const FRAME_MATERIALS = {
  paint: { label: 'Bois peint', roughness: .5, metalness: 0 },
  oak: { label: 'Chêne naturel', roughness: .6, metalness: 0, colour: '#a97b4c', grain: true },
  walnut: { label: 'Noyer', roughness: .55, metalness: 0, colour: '#5e3d27', grain: true },
  pine: { label: 'Pin clair', roughness: .65, metalness: 0, colour: '#d3a86c', grain: true },
  pvc: { label: 'PVC', roughness: .32, metalness: 0 },
  aluminium: { label: 'Aluminium laqué', roughness: .34, metalness: .65 },
  steel: { label: 'Acier', roughness: .42, metalness: .75 },
  iron: { label: 'Fer forgé', roughness: .55, metalness: .8, colour: '#23252a' },
  brass: { label: 'Laiton', roughness: .25, metalness: 1, colour: '#c3a052' },
  bronze: { label: 'Bronze', roughness: .4, metalness: .9, colour: '#6e4f34' }
};
export const FRAME_MATERIAL_LABELS = Object.fromEntries(Object.entries(FRAME_MATERIALS).map(([key, item]) => [key, item.label]));

export const WINDOW_DIVISIONS = ['auto', 'none', 'cross', 'grid', 'diamonds', 'border'];
export const DIVISION_LABELS = { auto: 'Selon la forme', none: 'Sans petits bois', cross: 'En croix', grid: 'Quadrillage', diamonds: 'Losanges au plomb', border: 'Bordure à l’ancienne' };

export const SURROUNDS = ['none', 'moulding', 'stone', 'brick', 'wood'];
export const SURROUND_LABELS = { none: 'Aucun', moulding: 'Moulure', stone: 'Pierre de taille', brick: 'Brique', wood: 'Bois épais' };

export const HINGES = ['left', 'right'];
export const HINGE_LABELS = { left: 'Gonds à gauche', right: 'Gonds à droite' };
export const DIRECTIONS = ['in', 'out'];
export const DIRECTION_LABELS = { in: 'Vers l’intérieur', out: 'Vers l’extérieur' };
export const SHUTTER_STYLES = ['louvered', 'solid', 'boards'];
export const SHUTTER_STYLE_LABELS = { louvered: 'Persiennes', solid: 'Pleins à panneaux', boards: 'Planches et barres' };

// Réglages ajoutés à la fenêtre, avec leur valeur d'origine : une ancienne fenêtre garde son aspect.
export const WINDOW_DEFAULTS = { opening: 'fixed', open: 0, hinge: 'left', direction: 'in', division: 'auto', gridCols: 2, gridRows: 3, transom: 0,
  material: 'paint', glassType: 'clear', tintColor: '#7fa3b8', surround: 'none', frameDepth: .11, shutterStyle: 'louvered', shutterOpen: 1 };

// Fenêtres des décors de base : « original » garde la menuiserie dessinée avec le décor.
export const BASE_WINDOW_DEFAULTS = { windowsOpen: false, baseWindowShape: 'original', baseWindowOpening: 'original', baseWindowMaterial: 'original', baseWindowGlass: 'original' };
export const BASE_WINDOW_CHOICES = {
  baseWindowShape: ['original', ...WINDOW_SHAPES], baseWindowOpening: ['original', ...WINDOW_OPENINGS],
  baseWindowMaterial: ['original', ...Object.keys(FRAME_MATERIALS)], baseWindowGlass: ['original', ...GLASS_TYPES]
};

const HEX = /^#[0-9a-f]{6}$/i;
const pick = (v, list, fallback) => list.includes(v) ? v : fallback;
const num = (v, min, max, fallback) => Number.isFinite(v) ? Math.round(Math.max(min, Math.min(max, v)) * 100) / 100 || 0 : fallback;

// Réglages de menuiserie et de vitrage d'une ouverture, ramenés à des valeurs admises.
export function cleanWindowOptions(input = {}) {
  const d = WINDOW_DEFAULTS;
  return {
    opening: pick(input.opening, WINDOW_OPENINGS, d.opening), open: num(input.open, 0, 1, d.open),
    hinge: pick(input.hinge, HINGES, d.hinge), direction: pick(input.direction, DIRECTIONS, d.direction),
    division: pick(input.division, WINDOW_DIVISIONS, d.division),
    gridCols: Math.round(num(input.gridCols, 1, 12, d.gridCols)), gridRows: Math.round(num(input.gridRows, 1, 12, d.gridRows)),
    transom: num(input.transom, 0, .45, d.transom),
    material: pick(input.material, Object.keys(FRAME_MATERIALS), d.material),
    glassType: pick(input.glassType, GLASS_TYPES, d.glassType),
    tintColor: typeof input.tintColor === 'string' && HEX.test(input.tintColor) ? input.tintColor.toLowerCase() : d.tintColor,
    surround: pick(input.surround, SURROUNDS, d.surround), frameDepth: num(input.frameDepth, .05, .3, d.frameDepth),
    shutterStyle: pick(input.shutterStyle, SHUTTER_STYLES, d.shutterStyle), shutterOpen: num(input.shutterOpen, 0, 1, d.shutterOpen)
  };
}

const model = (label, width, height, values = {}) => [label, { ...WINDOW_DEFAULTS, shape: 'classic', width, height, shutters: false, curtains: false, decor: 'none', sill: true, ...values }];

// Modèles prêts à poser : chacun remet tous les réglages à plat.
export const WINDOW_MODELS = [
  model('Simple', .8, 1),
  model('À volets', .7, .95, { shutters: true }),
  model('Petits carreaux', .75, 1.05, { shape: 'georgian' }),
  model('Cintrée à couronne', .75, 1.15, { shape: 'arched', decor: 'wreath' }),
  model('Vitrail en ogive', .6, 1.4, { shape: 'gothic', sill: false, glassType: 'stained', division: 'diamonds', material: 'iron', surround: 'stone' }),
  model('Œil-de-bœuf', .6, .6, { shape: 'round', sill: false, surround: 'moulding' }),
  model('Porte-fenêtre', 1.2, 1.9, { shape: 'french', sill: false, curtains: true, opening: 'double' }),
  model('Veillée aux bougies', .9, 1, { decor: 'candles', curtains: true }),
  model('À la française', 1.1, 1.25, { opening: 'double', division: 'grid', gridCols: 1, gridRows: 3 }),
  model('Ouvrant bois', .8, 1.1, { opening: 'casement', material: 'oak', division: 'cross', surround: 'wood' }),
  model('Oscillo-battante PVC', .9, 1.15, { opening: 'turntilt', material: 'pvc', glassType: 'double', division: 'none' }),
  model('Coulissante alu', 1.8, 1.25, { opening: 'sliding', material: 'aluminium', glassType: 'double', division: 'none', sill: false }),
  model('À guillotine', .85, 1.35, { opening: 'sash', division: 'grid', gridCols: 3, gridRows: 2, surround: 'moulding' }),
  model('À l’italienne', 1, .7, { opening: 'awning', direction: 'out', material: 'aluminium', division: 'none' }),
  model('Soufflet', .9, .5, { opening: 'hopper', division: 'none' }),
  model('Hublot pivotant', .8, .8, { shape: 'round', opening: 'pivot', material: 'brass', division: 'none', sill: false }),
  model('Jalousie', .7, 1, { opening: 'louver', material: 'aluminium', glassType: 'frosted', division: 'none' }),
  model('Accordéon', 2.4, 2.1, { opening: 'folding', material: 'walnut', glassType: 'double', division: 'none', sill: false }),
  model('Chalet rustique', .8, .9, { material: 'pine', opening: 'double', division: 'cross', shutters: true, shutterStyle: 'boards', shutterColor: '#8c1d26', surround: 'wood' }),
  model('Maison de brique', .85, 1.2, { shape: 'segmental', opening: 'sash', surround: 'brick', division: 'grid', gridCols: 2, gridRows: 2 }),
  model('Losanges au plomb', .9, 1.1, { opening: 'casement', material: 'iron', glassType: 'antique', division: 'diamonds', surround: 'stone' }),
  model('Salle de bains', .6, .8, { opening: 'turntilt', material: 'pvc', glassType: 'hammered', division: 'none' }),
  model('Pignon triangulaire', 1.6, .9, { shape: 'triangle', material: 'walnut', division: 'none', sill: false }),
  model('Grande baie miroir', 2.2, 1.5, { material: 'steel', glassType: 'mirror', division: 'grid', gridCols: 3, gridRows: 1, sill: false }),
  model('Imposte et vantaux', 1.3, 1.7, { shape: 'arched', opening: 'double', transom: .28, division: 'none', surround: 'stone' })
];

// Proportions imposées par la forme : un rond reste rond, un cintre garde ses montants.
export function shapeHeight(shape, width, height) {
  if (shape === 'round') return width;
  if (shape === 'arched') return Math.max(height, width * .75);
  if (shape === 'gothic') return Math.max(height, width);
  return height;
}
