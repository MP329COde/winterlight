// Ce qu'une IA doit savoir pour composer une maison, et lecture de sa réponse. Module pur, partagé entre
// l'atelier Maison, l'assistant intégré et le serveur MCP (l'IA de l'utilisateur).
import { FACES, GARLAND_COLORS, OPENING_KINDS, ROOF_FINISHES, ROOF_TYPES, WALL_FINISHES, WINDOW_DECOR, WINDOW_SHAPES, FEATURE_KINDS, cleanPlan } from './plan.js';
import { FRAME_MATERIALS, GLASS_TYPES, SURROUNDS, WINDOW_DIVISIONS, WINDOW_OPENINGS } from '../window-catalog.js';
import { HOUSE_TEMPLATES, templatePlan } from './templates.js';

export const HOUSE_GUIDE = `Plan d'une maison (mètres, façade avant vers +z, x à droite, sol y=0) :
{"name":"","trim":"#rrggbb","base":{"height":0..2,"finish":MUR,"color":"#rrggbb"},"snow":0..1,"lit":true,
"blocks":[{"id":"v1","x":0,"z":0,"width":1.5..40,"depth":1.5..30,"height":hauteur des murs sous le toit,"floors":1..10,
  "wall":{"finish":MUR,"color":"#rrggbb"},"roof":{"type":TOIT,"axis":"x" (faîte parallèle à la façade) ou "z" (pignon de face),"pitch":8..68,"overhang":0..1.2,"finish":COUVERTURE,"color":"#rrggbb"}}],
"openings":[{"kind":"window|bay|door|garage","block":"v1","face":"front|right|back|left","x":centre depuis le milieu de la façade,"y":bas depuis le sol,"width":,"height":,
  "frame":"#rrggbb","shape":FORME (fenêtre),"decor":DECOR (fenêtre),"shutters":false,"shutterColor":"#rrggbb","cols":1..40 (baie),"rows":1..5 (baie),"opening":OUVERTURE,"open":0..1,"material":MATIERE,"glassType":VERRE,"division":BOIS,"surround":ENTOURAGE,"color":"#rrggbb" (porte)}],
"garlands":[{"block":"v1","face":"front","points":[[x,y],[x,y]],"colors":LUMIERE,"greenery":true}],
"features":[{"kind":"${FEATURE_KINDS.join('|')}","block":"v1","face":"front","x":,"z":,"y":,"width":,"depth":,"height":}],
"decor":{"eaves":guirlande au bord du toit,"gables":sur les pignons,"frames":autour des fenêtres,"icicles":false,"colors":LUMIERE}}
MUR = ${Object.keys(WALL_FINISHES).join('|')} ; COUVERTURE = ${Object.keys(ROOF_FINISHES).join('|')} ; TOIT = ${ROOF_TYPES.join('|')}
OUVERTURE = ${WINDOW_OPENINGS.join('|')} ; MATIERE = ${Object.keys(FRAME_MATERIALS).join('|')}
VERRE = ${GLASS_TYPES.join('|')} ; BOIS = ${WINDOW_DIVISIONS.join('|')} ; ENTOURAGE = ${SURROUNDS.join('|')}
FORME = ${WINDOW_SHAPES.join('|')} ; DECOR = ${WINDOW_DECOR.join('|')} ; LUMIERE = ${GARLAND_COLORS.join('|')}
cheminée : x et z de -0.9 à 0.9 (fraction du toit) ; auvent et balcon : y = hauteur du plancher de l'auvent ou du balcon.
clocheton (belfry), girouette (weathervane) et croix (cross) se posent sur le toit, comme la cheminée (x, z) ; tourelle (tower : width = diamètre), horloge (clock), rosace (rose), colonnade (columns), perron (steps), store (awning, color), enseigne (sign, text, color), lanterne (lantern), jardinière (flowerbox), ailes de moulin (mill) : x le long de la façade, y = bas (moyeu pour mill).
"decor" accepte aussi "cornice" (corniches) et "quoins" (chaînage d'angle). Toits : mansard, stepped (pignons à redans), butterfly, pagoda, crenel (créneaux), spire (flèche de clocher), dome, onion (bulbe).
bow (bow-window vitré en saillie) : x, y = bas, width, height, depth ; terrace (terrasse en bois) : x, width, depth, height = épaisseur.
Une maison en L ou avec aile = plusieurs blocks côte à côte. Les fenêtres d'un étage ont le même y et la même hauteur.`;

export const HOUSE_SCHEMA = { type: 'object', properties: {
  name: { type: 'string' }, template: { type: 'string', enum: HOUSE_TEMPLATES.map(item => item.id), description: 'maison de départ ; les champs donnés la remplacent' },
  trim: { type: 'string' }, base: { type: 'object' }, snow: { type: 'number' }, lit: { type: 'boolean' },
  blocks: { type: 'array', items: { type: 'object' }, description: `volumes : width, depth, height, floors, x, z, wall{finish:${Object.keys(WALL_FINISHES).join('|')},color}, roof{type:${ROOF_TYPES.join('|')},axis,pitch,overhang,finish:${Object.keys(ROOF_FINISHES).join('|')},color}` },
  openings: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string', enum: OPENING_KINDS }, block: { type: 'string' }, face: { type: 'string', enum: FACES },
    x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' }, shape: { type: 'string', enum: WINDOW_SHAPES },
    opening: { type: 'string', enum: WINDOW_OPENINGS }, open: { type: 'number' }, material: { type: 'string', enum: Object.keys(FRAME_MATERIALS) }, glassType: { type: 'string', enum: GLASS_TYPES } }, required: ['kind'] } },
  garlands: { type: 'array', items: { type: 'object' } },
  features: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string', enum: FEATURE_KINDS } } } },
  decor: { type: 'object' }
} };

// Arguments d'un outil ou réponse d'un modèle → plan complet. base : plan à compléter.
export function planFromArgs(args, base) {
  const given = Object.fromEntries(Object.entries(args ?? {}).filter(([key, value]) => key !== 'template' && value !== undefined && value !== null));
  const start = args?.template ? templatePlan(args.template) : base ?? templatePlan('vide');
  // Des volumes neufs sans ouvertures données : celles de la maison de départ n'auraient plus de sens.
  if (given.blocks && !given.openings) start.openings = [];
  return cleanPlan({ ...start, ...given, decor: { ...start.decor, ...given.decor }, base: { ...start.base, ...given.base } });
}

export function parseAnswer(text, base) {
  const start = String(text).indexOf('{'), end = String(text).lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('L’IA n’a pas renvoyé de plan lisible.');
  let data;
  try { data = JSON.parse(String(text).slice(start, end + 1).replace(/,\s*([}\]])/g, '$1')); }
  catch { throw new Error('L’IA n’a pas renvoyé de plan lisible (JSON incomplet). Réessayez ou prenez un modèle plus grand.'); }
  if (!Array.isArray(data.blocks) || !data.blocks.length) throw new Error('La réponse de l’IA ne décrit aucun volume.');
  return planFromArgs(data, base);
}

export function question(description, plan, images) {
  return `Tu es architecte. Compose la maison demandée pour un décor de Noël enneigé.
${HOUSE_GUIDE}
Demande : ${description || (images ? 'reproduis la maison de la ou des images.' : 'une belle maison de Noël.')}
${images ? 'Les images montrent la maison voulue ou des détails (fenêtres, guirlandes) : respecte le nombre et la place des ouvertures, les couleurs et les matières.' : ''}
Plan actuel (à modifier si la demande le complète) : ${JSON.stringify(plan)}
Réponds uniquement par le JSON du plan complet, sans texte autour.`;
}
