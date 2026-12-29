// Sans IA : une description écrite choisit une maison de départ et l'ajuste (mots-clés). Module pur.
import { cleanPlan } from './plan.js';
import { templatePlan } from './templates.js';

const COLORS = { rouge: '#8e2a22', red: '#8e2a22', vert: '#2f5d46', green: '#2f5d46', bleu: '#27435c', blue: '#27435c', blanc: '#eeeae0', white: '#eeeae0',
  jaune: '#d9a93c', yellow: '#d9a93c', creme: '#e8d3b0', beige: '#d9c6a0', gris: '#8a8d92', grey: '#8a8d92', gray: '#8a8d92', noir: '#2a2c30', black: '#2a2c30', brun: '#6a4228', marron: '#6a4228', brown: '#6a4228', rose: '#c98a8a' };
const TEMPLATES = [['chapelle', /chapelle|eglise|church|chapel/], ['grange', /grange|barn/], ['ferme', /ferme|farm|en l\b/], ['manoir', /manoir|manor|chateau/],
  ['colombage', /colombage|alsac|timber/], ['nordique', /nordi|scandi|suedois|norveg/], ['moderne', /moderne|modern|contemporain|cube|villa/], ['triangle', /\ba[- ]?frame|en a\b|triang/],
  ['cabane', /cabane|rondins|cabin|refuge/], ['longere', /longere|longue/], ['boutique', /boutique|magasin|shop|commerce/], ['mini', /mini|tiny|petite maison/], ['chalet', /chalet/], ['cottage', /cottage|pavillon|maison/]];
const WALLS = [['logs', /rondins|logs/], ['timbered', /colombage/], ['siding', /bardage|clins|siding/], ['brick', /brique|brick/], ['drystone', /pierre seche/], ['ashlar', /pierre de taille/],
  ['stone', /(murs? (en|de) pierre|en pierre|stone)/], ['planks', /(en bois|planches|wooden|wood walls)/], ['plaster', /platre/], ['render', /enduit|crepi/]];
const ROOFS = [['slate', /ardoise|slate/], ['tile', /tuile|tile/], ['thatch', /chaume|thatch/], ['metal', /tole|metal|zinc/], ['planks', /bardeaux|shingle/]];
const SHAPES = [['flat', /toit plat|flat roof/], ['hip', /quatre pans|hip roof/], ['gambrel', /brise|mansarde|gambrel/], ['shed', /appentis|monopente|shed roof/], ['gable', /deux pans|gable/]];
const WINDOWS = [['arched', /cintre|arrondies|arched/], ['gothic', /ogive|gothi/], ['round', /rondes?|oeil.de.boeuf|round window/], ['georgian', /petits carreaux|georgian/]];
const NUMBERS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, one: 1, two: 2, three: 3, four: 4 };

const plainText = text => String(text ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe');
const first = (table, text) => table.find(([, pattern]) => pattern.test(text))?.[0];
const colorAfter = (text, subject) => {
  const found = new RegExp(`(?:${subject})[^,.;]{0,24}?\\b(${Object.keys(COLORS).join('|')})`).exec(text);
  return found ? COLORS[found[1]] : null;
};

// Renvoie { plan, understood } : understood liste ce qui a été reconnu.
export function planFromText(text, current) {
  const words = plainText(text), understood = [];
  const template = first(TEMPLATES, words);
  const plan = template ? templatePlan(template) : structuredClone(current);
  if (template) understood.push(`modèle ${template}`);
  const [main] = plan.blocks;

  const floors = /\b(\d|un|une|deux|trois|quatre|one|two|three|four)\s*(etages?|niveaux?|floors?|stor)/.exec(words);
  if (floors) {
    // « un étage » veut dire un étage au-dessus du rez-de-chaussée ; « deux niveaux » en compte deux.
    const count = (NUMBERS[floors[1]] ?? Number(floors[1])) + (/etage/.test(floors[2]) ? 1 : 0);
    const n = Math.max(1, Math.min(4, count));
    main.height = Math.round((main.height / main.floors) * n * 100) / 100; main.floors = n;
    understood.push(`${n} niveau(x)`);
  }
  for (const [pattern, key] of [[/(\d+(?:[.,]\d+)?)\s*m(?:etres?)? de (?:large|facade|longueur)/, 'width'], [/(\d+(?:[.,]\d+)?)\s*m(?:etres?)? de (?:profondeur|profond)/, 'depth']]) {
    const found = pattern.exec(words);
    if (found) { main[key] = Number(found[1].replace(',', '.')); understood.push(`${key === 'width' ? 'largeur' : 'profondeur'} ${found[1]} m`); }
  }
  const wall = first(WALLS, words), roof = first(ROOFS, words), shape = first(SHAPES, words), windows = first(WINDOWS, words);
  const wallColor = colorAfter(words, 'murs?|facades?|maison|chalet|walls?|house'), roofColor = colorAfter(words, 'toits?|toiture|roof');
  const doorColor = colorAfter(words, 'porte|door'), shutterColor = colorAfter(words, 'volets?|shutters?');
  for (const block of plan.blocks) {
    if (wall) { block.wall.finish = wall; block.wall.color = undefined; }
    if (wallColor) { block.wall.color = wallColor; if (!wall && !['siding', 'planks', 'logs', 'paint'].includes(block.wall.finish)) block.wall.finish = 'paint'; }
    if (roof) { block.roof.finish = roof; block.roof.color = undefined; }
    if (roofColor) { block.roof.finish = 'metal'; block.roof.color = roofColor; }
    if (shape) block.roof.type = shape;
  }
  if (wall) understood.push(`murs ${wall}`);
  if (roof) understood.push(`toit ${roof}`);
  if (shape) understood.push(`forme de toit ${shape}`);
  for (const o of plan.openings) {
    if (windows && o.kind === 'window') o.shape = windows;
    if (doorColor && o.kind === 'door') o.color = doorColor;
    if (/volets|shutters/.test(words) && o.kind === 'window') { o.shutters = true; if (shutterColor) o.shutterColor = shutterColor; }
  }
  if (windows) understood.push(`fenêtres ${windows}`);
  if (/guirlande|lumiere|illumin|light|garland/.test(words)) {
    plan.decor.eaves = plan.decor.gables = true;
    if (/fenetre|window/.test(words)) plan.decor.frames = true;
    plan.decor.colors = /multicolo|colore/.test(words) ? 'multicolor' : /sucre d.orge|candy|rouge et blanc/.test(words) ? 'candy' : /blanc froid|cold|bleute/.test(words) ? 'cold' : 'warm';
    understood.push('guirlandes');
  }
  if (/stalactite|glacon|icicle/.test(words)) { plan.decor.icicles = true; understood.push('stalactites'); }
  if (/sans neige|no snow/.test(words)) { plan.snow = 0; understood.push('sans neige'); } else if (/beaucoup de neige|enneige|snowy/.test(words)) { plan.snow = 1; understood.push('neige'); }
  for (const [kind, pattern] of [['chimney', /cheminee|chimney/], ['porch', /auvent|porche|porch/], ['balcony', /balcon/], ['dormer', /lucarne|dormer/]]) {
    if (pattern.test(words) && !plan.features.some(f => f.kind === kind)) { plan.features.push({ kind, block: main.id, face: 'front', ...(kind === 'balcony' ? { y: main.height / main.floors + .15, width: main.width - .6 } : {}) }); understood.push(kind); }
  }
  return { plan: cleanPlan(plan), understood };
}
