// Modèles de sapins décrits en données (content/trees/<id>.json).
// Module pur : aucune dépendance au DOM ni à WebGL, utilisable par l'application,
// l'éditeur, le serveur de l'éditeur (Node) et les tests.
//
// Un modèle JSON :
//  - remplace un modèle intégré quand son id est celui d'un modèle de src/tree-catalog.json ;
//  - ou ajoute un nouveau modèle (id libre), proposé comme sapin d'intérieur et en forêt.
import catalog from './tree-catalog.json' with { type: 'json' };
import { cleanDesign } from './tree-design.js';
import { ID_PATTERN } from './scene-data.js';

export const TREE_SPECIES = ['fir', 'spruce', 'cedar', 'pine', 'larch', 'juniper', 'white'];
export const TREE_BASES = ['wood', 'pot', 'stand', 'basket'];
// Les scènes référencent un modèle par un id de 40 caractères au plus (scene-data › treeModel).
export const TREE_ID_MAX = 40;
export const DEFAULT_TINT = [0.3, 0.36, 0.22];

// Paramètres numériques : bornes, pas, entier ou non, valeur par défaut des optionnels.
export const TREE_NUMBERS = {
  tiers: { min: 4, max: 40, integer: true, required: true },
  droop: { min: -0.4, max: 0.9, step: 0.01, required: true },
  shoot: { min: 0.15, max: 0.8, step: 0.01, required: true },
  irregularity: { min: 0, max: 0.6, step: 0.01, required: true },
  branchDensity: { min: 0.3, max: 2, step: 0.05, default: 1 },
  needleLength: { min: 0.5, max: 2, step: 0.05, default: 1 },
  crownWidth: { min: 0.5, max: 1.6, step: 0.05, default: 1 },
  trunkHeight: { min: 0, max: 0.4, step: 0.01, default: 0 },
  height: { min: 0.4, max: 1.2, step: 0.01, default: 1 }
};
export const PROFILE_LENGTH = { min: 8, max: 64 };
const KEYS = new Set(['id', 'name', 'species', 'base', 'profile', 'seed', 'frosted', 'outdoor', 'tint', 'decor', ...Object.keys(TREE_NUMBERS)]);

// Aide de l'éditeur : libellé et description courte de chaque paramètre.
export const TREE_PARAM_INFO = {
  id: { label: 'Identifiant', description: 'Nom de fichier du modèle (minuscules, chiffres et tirets). Reprendre l’id d’un modèle intégré le remplace.' },
  name: { label: 'Nom', description: 'Nom affiché dans les réglages (français obligatoire, anglais facultatif).' },
  species: { label: 'Essence', description: 'Famille botanique : forme des aiguilles et texture (sapin, épicéa, cèdre, pin).' },
  tiers: { label: 'Étages', description: 'Nombre d’étages de branches le long du tronc (4 à 40).' },
  droop: { label: 'Retombée', description: 'Courbure des branches : négatif, elles remontent ; positif, elles retombent.' },
  shoot: { label: 'Longueur des pousses', description: 'Longueur des rameaux garnis d’aiguilles, relative à la branche.' },
  irregularity: { label: 'Irrégularité', description: 'Variation aléatoire de la longueur des branches : 0 pour un sapin taillé, plus pour un port sauvage.' },
  base: { label: 'Pied', description: 'Support du sapin d’intérieur : rondin, pot, pied métallique ou panier.' },
  profile: { label: 'Silhouette', description: 'Rayon de la couronne du pied (premier point) à la pointe (dernier), en fraction de la hauteur.' },
  seed: { label: 'Graine', description: 'Nombre entier qui fixe le tirage aléatoire : changer la graine redistribue les branches.' },
  frosted: { label: 'Givré', description: 'Ajoute davantage de dépôts de neige sur les branches.' },
  outdoor: { label: 'En forêt', description: 'Le modèle peut aussi peupler les forêts des scènes extérieures.' },
  tint: { label: 'Teinte', description: 'Couleur moyenne des aiguilles (rouge, vert, bleu entre 0 et 1).' },
  branchDensity: { label: 'Densité des branches', description: 'Multiplie le nombre de branches et de rameaux par étage, sans changer les étages (1 = inchangé).' },
  needleLength: { label: 'Longueur des aiguilles', description: 'Allonge ou raccourcit les rameaux d’aiguilles (1 = inchangé).' },
  crownWidth: { label: 'Largeur de la couronne', description: 'Élargit ou affine toute la silhouette (1 = inchangé).' },
  trunkHeight: { label: 'Hauteur du fût', description: 'Part de tronc nu sous la couronne, en fraction de la hauteur : la silhouette est ramenée au-dessus (0 = inchangé).' },
  height: { label: 'Taille', description: 'Taille du sapin par rapport à la hauteur de la scène (1 = inchangé ; un petit sapin de table est à 0,6).' }
};

// Architecture botanique des modèles intégrés :
// espèce, étages, retombée, longueur des pousses, irrégularité, pied.
// La silhouette de référence (tree-catalog.json) reste indépendante de cette architecture.
const habits = {
  nordmann: ['fir', 19, .12, .36, .12, 'wood'],
  'bleu-glacier': ['spruce', 23, .18, .29, .16, 'pot'],
  'rameaux-retombants': ['cedar', 14, .65, .5, .28, 'stand'],
  'pin-candelabre': ['pine', 10, -.12, .58, .32, 'wood'],
  'fuseau-sombre': ['fir', 28, .04, .25, .08, 'pot'],
  'etages-emeraude': ['fir', 13, .08, .42, .15, 'wood'],
  'aiguilles-de-brume': ['spruce', 21, .24, .34, .22, 'basket'],
  'palmes-sombres': ['cedar', 16, .4, .48, .18, 'stand'],
  'plateaux-olive': ['fir', 12, .03, .44, .23, 'basket'],
  'bleu-ardoise': ['spruce', 17, .3, .32, .26, 'pot'],
  'fleche-sombre': ['fir', 25, .1, .28, .1, 'stand'],
  'pin-vaporeux': ['pine', 12, -.22, .65, .35, 'basket'],
  'jupe-frangee': ['cedar', 17, .5, .42, .25, 'wood'],
  'lance-forestiere': ['spruce', 22, .14, .3, .16, 'stand'],
  'vert-eau': ['spruce', 15, .16, .38, .2, 'pot'],
  'ramure-libre': ['pine', 15, -.02, .48, .4, 'basket'],
  'cone-moussu': ['fir', 27, .12, .32, .12, 'pot'],
  'parasols-verts': ['cedar', 12, .27, .54, .22, 'wood'],
  'vert-de-lichen': ['spruce', 19, .23, .37, .24, 'stand'],
  'pyramide-des-bois': ['fir', 22, .16, .36, .17, 'wood'],
  'houppier-touffu': ['fir', 30, .08, .4, .1, 'basket'],
  'etages-fins': ['spruce', 14, .2, .31, .21, 'stand'],
  'jupe-de-velours': ['fir', 24, .22, .39, .13, 'basket'],
  'rameaux-en-eventail': ['cedar', 15, .34, .52, .3, 'pot'],
  'coussins-de-neige': ['fir', 15, .28, .46, .2, 'wood'],
  'ramure-givree': ['spruce', 18, .36, .4, .3, 'pot'],
  'etages-saupoudres': ['fir', 13, .18, .43, .23, 'basket'],
  'manteau-bleute': ['spruce', 22, .32, .35, .18, 'stand'],
  'franges-de-givre': ['cedar', 16, .55, .47, .27, 'wood'],
  'neige-en-gradins': ['fir', 12, .24, .48, .24, 'basket'],
  'fleche-enneigee': ['spruce', 26, .2, .27, .12, 'pot'],
  'branchettes-blanches': ['spruce', 20, .26, .33, .21, 'stand'],
  // Paramètres optionnels propres à un modèle (septième case) : height, crownWidth, branchDensity…
  'sapin-scandinave': ['fir', 30, .06, .26, .06, 'pot'],
  'nordmann-dense': ['fir', 20, .14, .4, .04, 'wood', { branchDensity: 1.35 }],
  'epicea-branches-retombantes': ['spruce', 20, .42, .36, .2, 'stand', { needleLength: 1.2 }],
  'pin-etages-espaces': ['pine', 9, -.08, .55, .3, 'wood', { crownWidth: 1.1 }],
  'sapin-givre-blanc': ['fir', 18, .2, .32, .12, 'pot', { branchDensity: 1.2 }],
  'petit-sapin-de-table': ['spruce', 7, .2, .45, .08, 'pot', { height: .6, branchDensity: .7 }],
  'sapin-artificiel-regulier': ['fir', 16, .05, .3, 0, 'stand', { needleLength: .9 }],
  'sapin-penche-campagne': ['spruce', 17, .26, .3, .34, 'basket', { crownWidth: .9 }],
  'arbre-etages-nuages': ['cedar', 12, .3, .4, .25, 'stand', { trunkHeight: .1 }],
  'sapin-tordu-montagne': ['pine', 13, -.05, .45, .4, 'wood', { crownWidth: .95, needleLength: 1.1 }]
};

// Modèles intégrés, au format des fichiers content/trees (silhouette brute de la vignette).
// frosted : par défaut, un modèle hors intérieur (interior: false du catalogue) est givré.
export const BUILTIN_TREE_DEFINITIONS = catalog.models.map((model, seed) => {
  const [species, tiers, droop, shoot, irregularity, base, extra = {}] = habits[model.id];
  return {
    id: model.id, name: { fr: model.label }, species, tiers, droop, shoot, irregularity, base,
    profile: [...model.profile], seed, frosted: !model.interior, outdoor: model.outdoor !== false, tint: [...model.tint],
    ...extra
  };
});
export const BUILTIN_TREE_IDS = new Set(BUILTIN_TREE_DEFINITIONS.map(model => model.id));

export class TreeModelError extends Error {
  constructor(errors) {
    super(`Modèle de sapin invalide :\n- ${errors.join('\n- ')}`);
    this.name = 'TreeModelError';
    this.status = 400;
    this.errors = errors;
  }
}

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNumber = value => typeof value === 'number' && Number.isFinite(value);
const fr = list => list.map(value => `« ${value} »`).join(', ');

// Valide et normalise un modèle ; lève TreeModelError avec la liste complète des problèmes.
// Les paramètres optionnels absents restent absents (la fusion leur donne leur valeur neutre).
export function validateTreeModel(raw, { expectedId } = {}) {
  if (!isObject(raw)) throw new TreeModelError(['le fichier doit contenir un objet JSON.']);
  const errors = [], data = {};
  for (const key of Object.keys(raw)) if (!KEYS.has(key)) errors.push(`paramètre inconnu « ${key} ».`);

  if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id) || raw.id.length > TREE_ID_MAX) {
    errors.push(`id « ${raw.id} » invalide (minuscules, chiffres et tirets, ${TREE_ID_MAX} caractères au plus).`);
  } else if (expectedId !== undefined && raw.id !== expectedId) {
    errors.push(`l’id « ${raw.id} » ne correspond pas au fichier « ${expectedId} ».`);
  } else data.id = raw.id;

  if (!isObject(raw.name) || typeof raw.name.fr !== 'string' || !raw.name.fr.trim()) {
    errors.push('name.fr (nom français) est obligatoire.');
  } else if (raw.name.fr.length > 80) errors.push('name.fr : 80 caractères au plus.');
  else if (raw.name.en !== undefined && (typeof raw.name.en !== 'string' || raw.name.en.length > 80)) {
    errors.push('name.en doit être un texte de 80 caractères au plus.');
  } else {
    const extra = Object.keys(raw.name).filter(key => key !== 'fr' && key !== 'en');
    if (extra.length) errors.push(`name : langue inconnue ${fr(extra)} (fr et en seulement).`);
    else data.name = raw.name.en?.trim() ? { fr: raw.name.fr.trim(), en: raw.name.en.trim() } : { fr: raw.name.fr.trim() };
  }

  if (!TREE_SPECIES.includes(raw.species)) errors.push(`species « ${raw.species} » inconnue (valeurs : ${fr(TREE_SPECIES)}).`);
  else data.species = raw.species;
  if (!TREE_BASES.includes(raw.base)) errors.push(`base « ${raw.base} » inconnue (valeurs : ${fr(TREE_BASES)}).`);
  else data.base = raw.base;

  for (const [key, rule] of Object.entries(TREE_NUMBERS)) {
    const value = raw[key];
    if (value === undefined) { if (rule.required) errors.push(`${key} est obligatoire.`); continue; }
    if (!isNumber(value) || value < rule.min || value > rule.max || (rule.integer && !Number.isInteger(value))) {
      errors.push(`${key} doit être ${rule.integer ? 'un entier' : 'un nombre'} entre ${rule.min} et ${rule.max} (reçu : ${JSON.stringify(value)}).`);
    } else data[key] = value;
  }

  const { profile } = raw;
  if (!Array.isArray(profile) || profile.length < PROFILE_LENGTH.min || profile.length > PROFILE_LENGTH.max) {
    errors.push(`profile doit être une liste de ${PROFILE_LENGTH.min} à ${PROFILE_LENGTH.max} rayons.`);
  } else if (!profile.every(r => isNumber(r) && r >= 0 && r <= 1)) {
    errors.push('profile : chaque rayon doit être un nombre entre 0 et 1.');
  } else if (!profile.some(r => r > 0)) {
    errors.push('profile : au moins un rayon doit être supérieur à 0.');
  } else data.profile = [...profile];

  if (raw.seed !== undefined) {
    if (!Number.isInteger(raw.seed) || raw.seed < 0 || raw.seed > 1e6) errors.push('seed doit être un entier entre 0 et 1 000 000.');
    else data.seed = raw.seed;
  }
  for (const key of ['frosted', 'outdoor']) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] !== 'boolean') errors.push(`${key} doit valoir true ou false.`);
    else data[key] = raw[key];
  }
  if (raw.tint !== undefined) {
    if (!Array.isArray(raw.tint) || raw.tint.length !== 3 || !raw.tint.every(c => isNumber(c) && c >= 0 && c <= 1) || !(raw.tint[1] > 0)) {
      errors.push('tint doit être [rouge, vert, bleu] entre 0 et 1 (vert non nul).');
    } else data.tint = [...raw.tint];
  }

  if (raw.decor !== undefined) {
    const decor = cleanDesign(raw.decor);
    if (!decor) errors.push('decor doit être une décoration (suspensions, guirlandes, cimier).');
    else data.decor = decor;
  }

  if (errors.length) throw new TreeModelError(errors);
  return data;
}

// Ordre stable et lisible des clés pour les fichiers enregistrés.
export function serializeTreeModel(raw, options) {
  const data = validateTreeModel(raw, options);
  const order = ['id', 'name', 'species', 'base', 'tiers', 'droop', 'shoot', 'irregularity', 'seed', 'frosted', 'outdoor',
    'tint', 'branchDensity', 'needleLength', 'crownWidth', 'trunkHeight', 'height', 'profile', 'decor'];
  const sorted = Object.fromEntries(order.filter(key => data[key] !== undefined).map(key => [key, data[key]]));
  return `${JSON.stringify(sorted, null, 2)}\n`;
}

// Fût nu : la silhouette est comprimée au-dessus de trunkHeight (rayon nul en dessous), pour que
// branches, décorations, relief et obstacles suivent la même couronne surélevée.
function liftProfile(profile, trunkHeight) {
  const last = profile.length - 1, rows = Math.max(profile.length, 48);
  return Array.from({ length: rows }, (_, i) => {
    const t = i / (rows - 1);
    if (t < trunkHeight) return 0;
    const row = (t - trunkHeight) / (1 - trunkHeight) * last, j = Math.min(Math.floor(row), last);
    return profile[j] + (profile[Math.min(j + 1, last)] - profile[j]) * (row - j);
  });
}

// Modèle prêt pour le rendu (champs lus par conifer.js, christmas-tree.js, scene-overlay.js…).
// Sans paramètres optionnels, le résultat est identique à l'ancienne table codée en dur.
export function buildTreeModel(def, { seed = 0, custom = false } = {}) {
  const crownWidth = def.crownWidth ?? 1, branchDensity = def.branchDensity ?? 1, needleLength = def.needleLength ?? 1;
  const trunkHeight = def.trunkHeight ?? 0;
  const peak = Math.max(...def.profile);
  // Les dernières rangées de la vignette contiennent la flèche nue : compléter
  // progressivement sa couronne sans transformer le bas propre à chaque modèle.
  const profile = def.profile.map((radius, i) => {
    const t = i / (def.profile.length - 1);
    const value = t > .5 ? Math.max(radius, peak * .9 * Math.pow(1 - t, .9)) : radius;
    return crownWidth === 1 ? value : Math.min(1, value * crownWidth);
  });
  return {
    id: def.id, label: def.name.fr, name: def.name, outdoor: def.outdoor ?? true,
    profile: trunkHeight > 0 ? liftProfile(profile, trunkHeight) : profile, tint: def.tint ?? DEFAULT_TINT,
    interior: true, frosted: def.frosted ?? false,
    species: def.species,
    // branchDensity, needleLength et trunkHeight sont appliqués par conifer.js (branches par
    // étage, échelle des cartes d'aiguilles, base de la couronne) : étages et pousses restent bruts.
    tiers: def.tiers, droop: def.droop, shoot: def.shoot,
    irregularity: def.irregularity, base: def.base,
    seed: def.seed ?? seed,
    branchDensity, needleLength, crownWidth, trunkHeight, height: def.height ?? 1,
    custom, builtin: BUILTIN_TREE_IDS.has(def.id),
    ...(def.decor ? { decor: def.decor } : {})
  };
}

// Fusionne intégrés et fichiers personnalisés (liste de [id du fichier, JSON brut]) :
// un fichier de même id remplace le modèle intégré à sa place ; les autres s'ajoutent,
// triés par id. Un fichier invalide est ignoré et signalé via onError.
export function mergeTreeDefinitions(builtins, files = [], { onError } = {}) {
  const merged = builtins.map(def => ({ def, custom: false }));
  const added = [];
  for (const [fileId, raw] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
    let def;
    try { def = validateTreeModel(raw, { expectedId: fileId }); }
    catch (error) { onError?.(fileId, error); continue; }
    const index = merged.findIndex(item => item.def.id === def.id);
    if (index >= 0) merged[index] = { def: { ...def, seed: def.seed ?? merged[index].def.seed }, custom: true };
    else added.push({ def, custom: true });
  }
  return [...merged, ...added];
}

export function mergeTreeModels(builtins, files, options) {
  return mergeTreeDefinitions(builtins, files, options).map(({ def, custom }, index) => buildTreeModel(def, { seed: index, custom }));
}
