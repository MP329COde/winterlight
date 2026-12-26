// Reproduction d'un extérieur, étape par étape : le code impose l'ordre et un jugement critique
// (comparaison à l'image, écarts nommés) avant de passer à la suite. Module pur.

// Guirlandes et objets passent par le dessin : le modèle n'en sème plus au jugé.
const DECOR = ['build', 'sculpt', 'create_object'];
// De l'arrière vers l'avant, une seule chose à la fois : on ne décore pas un mur qui n'est pas juste.
export const STAGES = [
  { id: 'plan', label: 'Plan dessiné sur la photo', goal: 'measure, puis draw : horizon, le contour de chaque corps de bâtiment, chaque vitre et ses carreaux, auvents, poutres, terrasses, arbres, rive, neige, intérieur, guirlandes, objets.', tools: ['draw'], check: 'trait par trait sur la photo : chaque contour suit les bords réels (faîte, bords du toit, pied des murs), chaque vitre, poteau, terrasse. Les mètres annoncés sont-ils plausibles (porte 2,2 m) ?' },
  { id: 'volumes', label: 'Blender : les corps de bâtiment', goal: 'build : les murs, dans Blender, superposés à la photo.', tools: ['build'], check: 'zone par zone : contour superposé, profondeur, séparations entre corps, bardage et couleur des murs.' },
  { id: 'roofs', label: 'Blender : les toits', goal: 'build : toitures, débords, neige, auvents.', tools: ['build'], check: 'pente, faîte, débord, épaisseur, couverture, neige de chaque toit.' },
  { id: 'openings', label: 'Blender : vitres et portes', goal: 'build : les trous dans les murs, cadres, carreaux, portes.', tools: ['build'], check: 'chaque vitre une par une : place, taille, forme sous la pente, nombre de carreaux, couleur du cadre.' },
  { id: 'details', label: 'Blender : poutres et détails', goal: 'build : poteaux, poutres, bandeaux, cheminée (draw beams et panels).', tools: ['build'], check: 'chaque poteau, poutre et panneau superposé à la photo.' },
  { id: 'decks', label: 'Blender : terrasses et escaliers', goal: 'build : plancher, garde-corps, escalier, toit de véranda.', tools: ['build'], check: 'la terrasse va-t-elle jusqu’où elle va sur la photo (bord des vitres, bouts), hauteur, garde-corps, escalier.' },
  { id: 'sky', label: 'Ciel et lointains', goal: 'build : ciel et massifs.', tools: ['build'], check: 'couleurs du ciel en haut et à l’horizon, hauteur et place des montagnes.' },
  { id: 'ground', label: 'Sol, neige et eau', goal: 'build : relief de neige, lac et rive.', tools: ['build'], check: 'épaisseur et relief de la neige, forme et teinte du lac, texture de la glace ou de l’eau, reflets, tracé de la rive.' },
  { id: 'trees', label: 'Arbres', goal: 'build : chaque arbre du dessin.', tools: ['build'], check: 'genre, place, hauteur de chaque arbre, densité du fond, aucun arbre qui cache la maison à tort.' },
  { id: 'inside', label: 'Intérieur vu par les vitres', goal: 'build : sapin, meubles et lampes derrière les baies.', tools: ['build', 'sculpt', 'create_object'], check: 'chaque baie zoomée : ce qu’on voit à travers, sa place, sa couleur, la lumière.' },
  { id: 'garlands', label: 'Guirlandes', goal: 'build : chaque guirlande point par point.', tools: DECOR, check: 'chaque guirlande bord par bord : tracé, couleur, clignotement ; couronne.' },
  { id: 'objects', label: 'Objets dehors', goal: 'build : brasero, sièges, bûches, lanternes ; sculpt pour ce qui n’existe pas.', tools: DECOR, check: 'chaque objet : forme reconnaissable, taille, place, posé sur le sol ou la terrasse.' },
  { id: 'final', label: 'Contrôle final', goal: 'compare_elements et zoom sur toute l’image ; corrige les derniers écarts.', tools: DECOR, check: 'image entière, zone par zone.' }
];

// Outils toujours permis : regarder, et retoucher ce qui existe.
const ALWAYS = new Set(['decompose', 'survey', 'draw', 'measure', 'zoom', 'compare', 'compare_elements', 'screenshot', 'inspect_element', 'inspect_scene', 'check_scene', 'get_scene', 'get_catalog', 'get_model', 'find_asset', 'use_asset',
  'review_stage', 'edit_element', 'update_elements', 'remove_elements', 'optimize_scene', 'cut_zone', 'fix_scene', 'set_scene_settings', 'save_scene', 'ask_user', 'analyze']);
const MAX_ROUNDS = 3;
// Une fois le plan dessiné, le modèle n'a sous la main que ces outils : moins de choix, moins de confusions.
export const DRAWING_TOOLS = ['decompose', 'survey', 'draw', 'build', 'review_stage', 'measure', 'zoom', 'compare_elements', 'screenshot', 'get_scene', 'edit_element', 'update_elements', 'remove_elements', 'sculpt', 'create_object', 'save_scene'];
const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };

export const newPipeline = () => ({ index: 0, done: [], built: false, looked: false, rounds: 0, owed: false, blueprint: null });
export const stageOf = pipeline => STAGES[pipeline.index] ?? null;

export function allow(pipeline, name) {
  const stage = stageOf(pipeline);
  if (!stage) return;
  if (ALWAYS.has(name)) {
    if (stage.id !== 'plan' || !['update_elements', 'remove_elements', 'edit_element'].includes(name)) return;
  }
  if (stage.tools.includes(name)) return;
  const owner = STAGES.find(item => item.tools.includes(name));
  fail(`Étape en cours : « ${stage.label} » (${pipeline.index + 1}/${STAGES.length}). ${stage.goal}${owner ? ` « ${name} » viendra à l’étape « ${owner.label} ».` : ''}${stage.check ? ' Puis review_stage.' : ''}`);
}

// Après un outil réussi : on note ce qui a été construit et ce qui a été regardé.
export function record(pipeline, name) {
  const stage = stageOf(pipeline);
  if (!stage) return;
  if (stage.tools.includes(name)) {
    // build et draw rendent l'image comparée : elle compte comme un regard.
    pipeline.built = true; pipeline.looked = name === 'build' || name === 'draw';
  }
  // Redessiner ne corrige la scène qu'à l'étape du plan.
  if (name === 'draw' && stage.id !== 'plan') return;
  // Des écarts nommés restent dus tant que rien n'a été modifié.
  if (['edit_element', 'update_elements', 'remove_elements', 'set_scene_settings', 'optimize_scene', 'cut_zone', 'fix_scene'].includes(name)) { pipeline.owed = false; pipeline.looked = false; }
  else if (stage.tools.includes(name)) pipeline.owed = false;
  if (['measure', 'zoom', 'compare', 'compare_elements'].includes(name)) pipeline.looked = true;
}

function advance(pipeline) {
  pipeline.done.push(stageOf(pipeline).id);
  pipeline.index++;
  Object.assign(pipeline, { built: false, looked: false, rounds: 0, owed: false });
  const next = stageOf(pipeline);
  return next ? `Étape suivante (${pipeline.index + 1}/${STAGES.length}) : « ${next.label} ». ${next.goal} Juge seulement cette étape : les suivantes ne sont pas encore construites.` : 'Toutes les étapes sont faites : enregistre et résume honnêtement ce qui diffère encore.';
}

// Étape validée par le code (relevé guidé), sans jugement du modèle.
export const pass = pipeline => advance(pipeline);

// Rien à faire à cette étape (pas de lac, pas de terrasse…) : on passe.
export const skip = (pipeline, why) => `Étape « ${stageOf(pipeline).label} » sans objet (${why}). ${advance(pipeline)}`;

// Jugement critique d'une étape : écarts nommés, ou validation après avoir regardé.
export function review(pipeline, { differences = [], verdict } = {}) {
  const stage = stageOf(pipeline);
  if (stage?.id === 'final' && verdict === 'ok') return `Contrôle final validé. ${advance(pipeline)}`;
  if (!stage?.check) fail('Aucune étape à juger : commence par draw.');
  if (!pipeline.built) fail(`Rien n’a encore été construit à l’étape « ${stage.label} » : ${stage.goal}`);
  if (pipeline.owed) fail('Tu n’as rien corrigé depuis les écarts que tu as nommés : modifie d’abord (l’outil de l’étape, edit_element ou update_elements), puis regarde, puis juge.');
  if (!pipeline.looked) fail('Regarde avant de juger : measure, zoom ou compare_elements sur cette étape.');
  const found = (Array.isArray(differences) ? differences : []).map(String).filter(item => item.trim().length > 8);
  // Un premier « tout va bien » sans le moindre écart n'est pas un regard critique.
  if (!found.length && !pipeline.rounds) {
    pipeline.rounds++;
    pipeline.looked = false;
    fail(`Trop rapide : aucune reproduction n’est parfaite du premier coup. Zoome encore et cherche : ${stage.check}`);
  }
  pipeline.rounds++;
  // « ok » clôt l'étape : les remarques qui l'accompagnent sont gardées, elles ne la bloquent pas.
  if (verdict === 'ok') return `Étape « ${stage.label} » validée. ${advance(pipeline)}`;
  // Après plusieurs vraies corrections, on avance en gardant trace de ce qui reste.
  if (pipeline.rounds > MAX_ROUNDS) return `Écarts restants notés (${found.join(' ; ') || 'aucun'}). ${advance(pipeline)}`;
  pipeline.looked = false;
  pipeline.owed = found.length > 0;
  return `${found.length} écart(s) à corriger MAINTENANT, un par un : ${found.join(' ; ') || '(aucun nommé)'}. Ne juge que « ${stage.label} » : ce qui relève des étapes suivantes n’est pas encore construit, c’est normal. Puis regarde de nouveau et review_stage.`;
}
