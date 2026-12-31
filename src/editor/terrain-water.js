// Onglet « Eau » du terrain : verser l'eau dans un creux, la vider, poser un lac tout prêt. Les gestes
// sont enregistrés avec ceux du terrain : un lac reste retouchable au pinceau.
import { cellAt, cellPoint, GROUND_LIMITS } from '../ground.js';
import { fillLevel, LAKES, lakeStrokes, POND_MARGIN, WATER_LIMIT } from '../pond.js';
import { WATER_PRESETS } from '../water-look.js';
import { t } from '../i18n.js';
import { groundControl, groundElement, replaceStrokes, trialField } from './terrain-tools.js';

export const WATER_TOOLS = {
  pour: { label: 'Verser l’eau', color: '#6fc3ff', help: 'Cliquez dans un creux : il se remplit. Sur un sol plat, une cuvette est creusée d’abord.' },
  drain: { label: 'Vider', color: '#ff8f8f', help: 'Cliquez sur une eau pour la retirer.' },
  ...Object.fromEntries(Object.entries(LAKES).map(([id, lake]) => [`lake-${id}`, { label: lake.label, color: '#8fe0ff', help: 'Cliquez au sol : le lac est creusé et rempli d’un coup.', lake: id }]))
};

// Étendues d'eau réellement visibles.
export const waterBodies = ed => groundControl(ed)?.bodies() ?? [];

// Indices, parmi tous les gestes, des eaux comprises dans une étendue.
const inside = (strokes, body) => strokes.flatMap((stroke, i) => stroke.op === 'water' && body.cells.has(cellAt(...stroke.p[0])) ? [i] : []);
// Le geste qui a versé l'eau d'une étendue (`body.index` : son rang parmi les eaux).
export const waterStroke = (ed, body) => groundElement(ed.doc)?.params.strokes.filter(stroke => stroke.op === 'water')[body.index];

export function drainWater(ed, body) {
  const gone = new Set(inside(groundElement(ed.doc).params.strokes, body));
  replaceStrokes(ed, strokes => strokes.filter((_, i) => !gone.has(i)));
}

// Change l'eau d'une étendue (niveau, glace, allure, réglages) sans déplacer son rang.
export function updateWater(ed, body, patch) {
  // Par le rang : l'enregistrement travaille sur une copie du document.
  replaceStrokes(ed, strokes => {
    let rank = -1;
    return strokes.map(stroke => stroke.op === 'water' && ++rank === body.index ? { ...stroke, ...patch } : stroke);
  });
}

const rounded = v => Math.round(v * 100) / 100;
// Remplissage actuel d'une étendue (0 à 100) et hauteur à enregistrer pour un autre remplissage.
export function fillOf(ed, body) {
  const basin = groundControl(ed)?.basin(...waterStroke(ed, body).p[0]);
  return basin ? Math.round(Math.max(20, Math.min(100, 100 * (1 - (basin.spill - POND_MARGIN - body.level) / basin.depth)))) : 100;
}
export function levelFor(ed, body, percent) {
  const basin = groundControl(ed)?.basin(...waterStroke(ed, body).p[0]);
  return basin ? rounded(fillLevel(basin, percent / 100)) : body.level;
}

// Un clic avec un outil d'eau. `state` : remplissage, glace, allure, réglages et taille choisis ; `say`
// explique un refus. Renvoie le rang de l'eau versée ou désignée, pour la régler.
export function useWater(ed, tool, [x, z], state, say) {
  const element = groundElement(ed.doc), control = groundControl(ed);
  if (!element || !control) return null;
  const bodies = waterBodies(ed), cell = cellAt(x, z), existing = bodies.find(body => body.cells.has(cell));
  if (tool === 'drain') {
    if (existing) drainWater(ed, existing); else say(t('Cliquez sur de l’eau pour la vider.'), 'error');
    return null;
  }
  const lake = WATER_TOOLS[tool].lake;
  // Une eau déjà là : on la désigne, ses réglages s'affichent.
  if (existing) return existing.index;
  if (bodies.length >= WATER_LIMIT) { say(t('Nombre maximal d’étendues d’eau atteint : videz-en une.'), 'error'); return null; }
  const radius = Math.max(1.5, state.radius);
  let added = lake ? lakeStrokes(lake, x, z, radius) : [];
  let basin = control.basin(x, z, trialField(element, added));
  // Verser sur un sol plat : on creuse d'abord une cuvette.
  if (!lake && (!basin || basin.depth < .2)) {
    added = [{ op: 'lower', r: radius, f: 1, p: [[x, z]], paint: 'gravel' }];
    basin = control.basin(x, z, trialField(element, added));
  }
  if (!basin) { say(t('L’eau ne tient pas ici : creusez davantage ou relevez les bords.'), 'error'); return null; }
  const water = {
    op: 'water', r: 1, f: 0, p: [cellPoint(basin.deepest)], h: rounded(fillLevel(basin, state.fill / 100)),
    ...(state.ice || LAKES[lake]?.ice ? { ice: true } : {}), ...(state.look ? { look: state.look } : {}),
    // Le lac rocheux a de vrais blocs sur sa rive.
    ...(Object.keys(state.set).length || lake === 'rocks' ? { set: { ...(lake === 'rocks' ? { rocks: 26 } : {}), ...state.set } } : {})
  };
  if (element.params.strokes.length + added.length + 1 > GROUND_LIMITS.strokes) { say(t('Le terrain a atteint sa limite de gestes.'), 'error'); return null; }
  // Les eaux que ce creux rejoint ne font plus qu'une avec la nouvelle.
  const merged = stroke => stroke.op === 'water' && basin.cells.has(cellAt(...stroke.p[0]));
  const index = element.params.strokes.filter(stroke => stroke.op === 'water' && !merged(stroke)).length;
  replaceStrokes(ed, strokes => [...strokes.filter(stroke => !merged(stroke)), ...added, water]);
  return index;
}

export const WATER_LOOKS = [['', 'Calme'], ...WATER_PRESETS.map(([id, label]) => [id, label])];
