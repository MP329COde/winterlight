// Décoration d'un sapin décrite en données : boules et suspensions posées une à une, guirlandes et
// cimier. Module pur (ni three.js ni DOM) : validé ici, construit par tree-design-build.js.
// Une place est repérée sur l'arbre, pas dans l'espace : t (hauteur 0..1), angle (radians autour du
// tronc) et reach (avancée le long de la branche) ; la même décoration tient donc sur tous les modèles.
import { cleanProgram } from './blink-program.js';
import { BLINKS, BULB_SHAPES, MAX_PALETTE, cleanPalette } from './garland-wire.js';

export const ORNAMENT_SHAPES = {
  ball: 'Boule', ribbed: 'Boule côtelée', drop: 'Goutte', onion: 'Bulbe', olive: 'Olive', band: 'Boule à ruban doré', dots: 'Boule à pois',
  swirl: 'Boule à spirale', heart: 'Cœur', star: 'Étoile', bell: 'Clochette', snowflake: 'Flocon', icicle: 'Glaçon', candyCane: 'Sucre d’orge',
  woodStar: 'Étoile de bois', strawStar: 'Étoile de paille', gingerbread: 'Pain d’épices', orangeSlice: 'Orange séchée', velvetBow: 'Nœud', pinecone: 'Pomme de pin'
};
// Formes peintes d'origine : la couleur choisie les teinte (blanc = couleurs naturelles).
export const PAINTED_SHAPES = new Set(['bell', 'snowflake', 'icicle', 'candyCane', 'woodStar', 'strawStar', 'gingerbread', 'orangeSlice', 'velvetBow']);
export const FINISHES = { lacquer: 'Laquée', satin: 'Satinée', glass: 'Verre', mirror: 'Miroir', matte: 'Mate', glitter: 'Pailletée' };
export const GARLAND_TYPES = {
  lights: 'Guirlande lumineuse', beads: 'Perles', tinsel: 'Guirlande brillante', ribbon: 'Ruban', rope: 'Cordon torsadé', popcorn: 'Pop-corn',
  paperchain: 'Chaîne de papier', pompoms: 'Pompons', berries: 'Baies rouges', stars: 'Étoiles', bells: 'Clochettes', oranges: 'Oranges et cannelle', pennants: 'Fanions'
};
export const GARLAND_PATHS = { spiral: 'En spirale', swags: 'En festons', drops: 'En retombées', rings: 'En cercles', free: 'Tracé à la main' };
export const TOPPER_SHAPES = { star: 'Étoile', starburst: 'Soleil', snowflake: 'Flocon', spire: 'Flèche', bow: 'Nœud', angel: 'Ange', none: 'Aucun' };
export const MAX_ORNAMENTS = 600, MAX_GARLANDS = 10, MAX_PATH_POINTS = 80;

export const ORNAMENT_DEFAULT = Object.freeze({ shape: 'ball', finish: 'lacquer', color: '#b01822', size: 1, t: .5, angle: 0, reach: .92 });
export const GARLAND_DEFAULT = Object.freeze({
  type: 'lights', path: 'spiral', from: .14, to: .86, turns: 6, phase: 0, sag: .5, reach: 1, size: 1,
  colors: ['#d9b25a', '#f4efe0'], lit: false, bulb: 'mini', bulbColors: ['#ffc27b'], bulbSize: 1, density: 12,
  blink: 'scene', speed: 1, points: []
});

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v, min, max, fallback) => Number.isFinite(v) ? Math.round(Math.max(min, Math.min(max, v)) * 1000) / 1000 : fallback;
const pick = (v, table, fallback) => Object.hasOwn(table, v) ? v : fallback;
const color = (v, fallback) => typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : fallback;
const palette = (v, fallback) => { const list = cleanPalette(v); return list?.length ? list.slice(0, MAX_PALETTE) : [...fallback]; };
const TAU = Math.PI * 2;
export const wrapAngle = a => ((a % TAU) + TAU) % TAU;

export function cleanOrnament(o) {
  const d = ORNAMENT_DEFAULT;
  return { shape: pick(o?.shape, ORNAMENT_SHAPES, d.shape), finish: pick(o?.finish, FINISHES, d.finish), color: color(o?.color, d.color),
    size: num(o?.size, .3, 3, 1), t: num(o?.t, .02, .99, d.t), angle: num(wrapAngle(Number(o?.angle) || 0), 0, TAU, 0), reach: num(o?.reach, .25, 1.05, d.reach) };
}

export function cleanGarland(g) {
  const d = GARLAND_DEFAULT;
  const out = {
    type: pick(g?.type, GARLAND_TYPES, d.type), path: pick(g?.path, GARLAND_PATHS, d.path),
    from: num(g?.from, .02, .98, d.from), to: num(g?.to, .02, .98, d.to), turns: num(g?.turns, .5, 24, d.turns), phase: num(g?.phase, 0, 1, 0),
    sag: num(g?.sag, 0, 1.5, d.sag), reach: num(g?.reach, .5, 1.25, 1), size: num(g?.size, .3, 3, 1),
    colors: palette(g?.colors, d.colors), lit: g?.lit === true || g?.type === 'lights',
    bulb: BULB_SHAPES.includes(g?.bulb) ? g.bulb : d.bulb, bulbColors: palette(g?.bulbColors, d.bulbColors), bulbSize: num(g?.bulbSize, .3, 3, 1),
    density: num(g?.density, 2, 40, d.density), blink: BLINKS.includes(g?.blink) ? g.blink : 'scene', speed: num(g?.speed, .2, 4, 1),
    points: Array.isArray(g?.points) ? g.points.slice(0, MAX_PATH_POINTS).filter(p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite))
      .map(([t, a, r]) => [num(t, .02, .99, .5), num(wrapAngle(a), 0, TAU, 0), num(r, .25, 1.2, 1)]) : []
  };
  const program = cleanProgram(g?.program);
  if (program) out.program = program;
  return out;
}

// Décoration nettoyée, ou undefined si la valeur n'en est pas une.
export function cleanDesign(design) {
  if (!design || typeof design !== 'object' || Array.isArray(design)) return undefined;
  return {
    ornaments: (Array.isArray(design.ornaments) ? design.ornaments : []).slice(0, MAX_ORNAMENTS).map(cleanOrnament),
    garlands: (Array.isArray(design.garlands) ? design.garlands : []).slice(0, MAX_GARLANDS).map(cleanGarland),
    topper: { shape: pick(design.topper?.shape, TOPPER_SHAPES, 'star'), color: color(design.topper?.color, '#e8b84a') }
  };
}

// ——— Dispositions prêtes à l'emploi ———
const hash = (a, b = 0) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

// Répartit « count » suspensions : hauteur en suite de Weyl (plus dense en bas, où l'arbre est large),
// angle à l'angle d'or : aucune colonne ni rangée, quel que soit le nombre.
export function scatter(count, pickOne, { from = .16, to = .85, seed = 1, sizes = [.75, 1.35], reach = [.86, 1] } = {}) {
  return Array.from({ length: count }, (_, i) => {
    // Hauteur et angle tirés de deux suites indépendantes (R2) : sinon les boules dessinent une spirale.
    const u = (i * .7548776662 + .17 * seed) % 1, t = from + (to - from) * (1 - Math.sqrt(1 - u * .92));
    const spec = pickOne(i, t);
    const big = hash(i, seed + 3);
    return cleanOrnament({ ...spec, t: t + (hash(i, seed) - .5) * .02, angle: ((i * .5698402909) % 1) * TAU + seed + hash(i, seed + 1) * .3,
      reach: reach[0] + (reach[1] - reach[0]) * hash(i, seed + 2),
      size: (spec.size ?? 1) * (sizes[0] + (sizes[1] - sizes[0]) * big * big) * (1.18 - t * .4) });
  });
}
const cycle = (...specs) => i => specs[i % specs.length];
const o = (shape, color, finish = 'lacquer', size = 1) => ({ shape, color, finish, size });
const g = (type, extra = {}) => cleanGarland({ type, ...extra });
const lights = (bulbColors, extra = {}) => g('lights', { bulbColors, turns: 9, density: 14, reach: .9, ...extra });
const preset = (id, label, swatch, build) => ({ id, label, swatch, build });
const GOLD = '#d7a23c', RED = '#a80f1c', GREEN = '#0f5a34', WHITE = '#f2efe6', SILVER = '#cfd4dc';

export const TREE_PRESETS = [
  preset('classique', 'Classique rouge et or', [RED, GOLD, GREEN], () => ({
    ornaments: scatter(96, cycle(o('ball', RED), o('ribbed', GOLD, 'satin'), o('ball', GOLD, 'mirror'), o('drop', RED, 'glass'), o('band', RED), o('ball', RED, 'matte', .8), o('bell', '#ffffff', 'lacquer', .9))),
    garlands: [lights(['#ffc27b']), g('beads', { colors: [GOLD], turns: 6, path: 'swags', from: .2, to: .8 })], topper: { shape: 'star', color: '#f0bc48' } })),
  preset('nordique', 'Nordique blanc et bois', [WHITE, '#c59a64', RED], () => ({
    ornaments: scatter(84, cycle(o('ball', WHITE, 'matte'), o('strawStar', '#ffffff', 'matte', 1.3), o('woodStar', '#ffffff', 'matte', 1.3), o('ball', WHITE, 'satin'), o('heart', RED, 'matte'), o('orangeSlice', '#ffffff', 'lacquer', 1.1), o('dots', '#8c1620', 'matte'))),
    garlands: [lights(['#ffd9a0'], { bulb: 'pearl' }), g('pompoms', { colors: [WHITE, RED], turns: 5, path: 'spiral', sag: .3 })], topper: { shape: 'snowflake', color: '#ffffff' } })),
  preset('royal', 'Bleu royal et argent', ['#14307a', SILVER, '#7fa8d8'], () => ({
    ornaments: scatter(96, cycle(o('ball', '#14307a'), o('ribbed', SILVER, 'satin'), o('ball', SILVER, 'mirror'), o('drop', '#7fa8d8', 'glass'), o('ball', '#1c46a8', 'glitter'), o('snowflake', '#ffffff', 'lacquer', 1.2), o('onion', '#14307a', 'mirror'))),
    garlands: [lights(['#cfe0ff', '#7fc4ff']), g('tinsel', { colors: [SILVER, '#7fa8d8'], turns: 5 })], topper: { shape: 'spire', color: '#dfe6f4' } })),
  preset('givre', 'Givre et cristal', ['#eaf4ff', '#a8cfe8', '#ffffff'], () => ({
    ornaments: scatter(110, cycle(o('icicle', '#ffffff', 'glass', 1.2), o('snowflake', '#ffffff', 'lacquer', 1.3), o('drop', '#d6ecff', 'glass'), o('ball', '#ffffff', 'glitter'), o('ball', '#e8f2ff', 'mirror', .8))),
    garlands: [lights(['#eef6ff'], { bulb: 'snowflake', density: 8, blink: 'sparkle', speed: .7 }), g('beads', { colors: ['#f4fbff', '#a8cfe8'], path: 'swags', turns: 5 })], topper: { shape: 'snowflake', color: '#e8f4ff' } })),
  preset('gourmand', 'Gourmand', ['#c4121f', '#fff6ee', '#9a5a2b'], () => ({
    ornaments: scatter(80, cycle(o('candyCane', '#ffffff', 'lacquer', 1.2), o('gingerbread', '#ffffff', 'matte', 1.3), o('swirl', '#c4121f'), o('ball', '#fff6ee', 'satin'), o('orangeSlice', '#ffffff'), o('heart', '#c4121f'))),
    garlands: [lights(['#ff3b30', '#ffffff']), g('popcorn', { colors: ['#f6ecd2', '#f6ecd2', '#f6ecd2', '#a80f1c'], path: 'swags', turns: 6 }), g('rope', { colors: [RED, WHITE], turns: 4, from: .18, to: .82 })], topper: { shape: 'bow', color: '#ffffff' } })),
  preset('emeraude', 'Émeraude et cuivre', [GREEN, '#b06a3b', GOLD], () => ({
    ornaments: scatter(90, cycle(o('ball', '#0d6a42'), o('ball', '#b06a3b', 'mirror'), o('ribbed', '#1b7f5a', 'satin'), o('onion', '#b06a3b'), o('ball', '#0d6a42', 'glitter'), o('pinecone', '#d8a878'))),
    garlands: [lights(['#ffc04a']), g('ribbon', { colors: ['#b06a3b'], turns: 4, sag: .4 })], topper: { shape: 'starburst', color: '#e0a060' } })),
  preset('poudre', 'Rose poudré', ['#dba0ac', '#eed9c4', '#9e4058'], () => ({
    ornaments: scatter(92, cycle(o('ball', '#dba0ac', 'satin'), o('ball', '#eed9c4', 'matte'), o('drop', '#f3c6cf', 'glass'), o('ball', '#c98b74', 'mirror'), o('velvetBow', '#e8b0bc', 'matte', 1.1), o('heart', '#9e4058'))),
    garlands: [lights(['#ffd9a0'], { bulb: 'pearl' }), g('ribbon', { colors: ['#eed9c4'], turns: 4 }), g('beads', { colors: ['#f4ecd8'], path: 'swags', turns: 7 })], topper: { shape: 'bow', color: '#f0c0ca' } })),
  preset('etages', 'Étages de couleurs', ['#c81428', '#e8a020', '#2050b0'], () => {
    const bands = ['#c81428', '#e86a18', '#e8b020', '#1f8a48', '#1f5ab8', '#6a2a9a'];
    const band = t => bands[Math.min(bands.length - 1, Math.floor((t - .16) / .7 * bands.length))];
    return { ornaments: scatter(132, (i, t) => o(['ball', 'ball', 'ribbed'][i % 3], band(t), ['lacquer', 'mirror', 'satin'][i % 3]), { sizes: [.8, 1.15] }),
      garlands: [lights(['#ffffff'], { density: 12 })], topper: { shape: 'star', color: '#ffffff' } };
  }),
  preset('vintage', 'Vintage multicolore', ['#d02828', '#1f9a50', '#2858c8'], () => ({
    ornaments: scatter(88, cycle(o('ball', '#d02828'), o('onion', '#1f9a50', 'mirror'), o('band', '#2858c8'), o('drop', '#e8a020'), o('ribbed', '#b0309a', 'satin'), o('olive', '#18a0a8', 'mirror'), o('dots', '#d02828'))),
    garlands: [lights(['#ff2a20', '#20ff4a', '#2a5cff', '#ffa31a'], { bulb: 'retro', density: 8, bulbSize: 1.3, blink: 'chase', speed: .5 }), g('tinsel', { colors: [GOLD], turns: 6 })], topper: { shape: 'star', color: '#e8b84a' } })),
  preset('nature', 'Nature séchée', ['#c9621a', '#8a5a2c', '#d9b45c'], () => ({
    ornaments: scatter(76, cycle(o('pinecone', '#ffffff', 'matte', 1.2), o('orangeSlice', '#ffffff', 'lacquer', 1.3), o('strawStar', '#ffffff', 'matte', 1.2), o('woodStar', '#ffffff', 'matte'), o('ball', '#8a5a2c', 'matte'), o('velvetBow', '#c9a070', 'matte'))),
    garlands: [lights(['#ffb866'], { bulb: 'pearl' }), g('oranges', { path: 'swags', turns: 5 }), g('berries', { colors: ['#a3121c'], turns: 4, phase: .5 })], topper: { shape: 'angel', color: '#ffffff' } })),
  preset('or', 'Tout or', ['#f0c050', '#c9932e', '#fff0bd'], () => ({
    ornaments: scatter(120, cycle(o('ball', GOLD, 'mirror'), o('ball', '#f0c870', 'glitter'), o('ribbed', GOLD, 'satin'), o('drop', '#fff0bd', 'glass'), o('star', '#f0c050', 'mirror'), o('ball', '#a87820', 'matte'))),
    garlands: [lights(['#ffc04a'], { density: 18 }), g('tinsel', { colors: [GOLD, '#fff0bd'], turns: 7 })], topper: { shape: 'starburst', color: '#f4c860' } })),
  preset('epure', 'Épuré lumières et boules', [WHITE, '#ffc27b', '#d7a23c'], () => ({
    ornaments: scatter(32, cycle(o('ball', WHITE, 'matte'), o('ball', GOLD, 'mirror'), o('ball', WHITE, 'glass')), { sizes: [1, 1.7] }),
    garlands: [lights(['#ffc27b'], { density: 20, turns: 12, bulbSize: .8 })], topper: { shape: 'none' } })),
  preset('fete', 'Fête lumineuse', ['#ff2a8a', '#20e0ff', '#ffd020'], () => ({
    ornaments: scatter(70, cycle(o('ball', '#e0207a', 'mirror'), o('ball', '#18b8d8', 'mirror'), o('ball', '#e8b818', 'glitter'), o('star', '#ffffff', 'glitter'))),
    garlands: [lights(['#ff2a8a', '#20e0ff', '#ffd020'], { bulb: 'globe', path: 'drops', turns: 18, density: 12, blink: 'comet' }), g('pennants', { colors: ['#e0207a', '#18b8d8', '#e8b818'], turns: 4, path: 'swags' })], topper: { shape: 'starburst', color: '#ffffff' } }))
];
export const TREE_PRESET_IDS = TREE_PRESETS.map(item => item.id);
export const presetDesign = id => cleanDesign(TREE_PRESETS.find(item => item.id === id)?.build());

// Choix « model » : décoration du modèle de sapin, sinon l'habillage d'origine (null).
export function resolveDesign(choice, modelDesign) {
  if (choice && typeof choice === 'object') return cleanDesign(choice) ?? null;
  if (choice === 'origin') return null;
  return presetDesign(choice) ?? modelDesign ?? null;
}
