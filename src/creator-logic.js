// Logique pure de la page « Créer » (aucun DOM) : historique borné, modèles enregistrés localement, description des
// champs d'un élément à partir de ELEMENT_TYPES, messages d'erreur en français courant, dispersion, réglages de scène.
// Séparée de creator-panel.js pour être testée sans navigateur.
import { ELEMENT_TYPES, uniqueId } from './scene-data.js';

export const PRESETS_KEY = 'winterlight.creator.presets.v1';
export const MAX_PRESETS = 60;
export const MAX_ELEMENTS = 150;
export const HISTORY_LIMIT = 60;

const clone = value => JSON.parse(JSON.stringify(value));
const finite = value => typeof value === 'number' && Number.isFinite(value);
const HEX = /^#[0-9a-f]{6}$/i;

// --- Historique ------------------------------------------------------------------------------------------------
// Pile d'instantanés (JSON) bornée. record(état, clé) se place AVANT une modification ; deux enregistrements de même
// clé consécutifs (un geste de curseur) ne comptent que pour un seul pas, jusqu'à breakGesture().
export function createHistory(limit = HISTORY_LIMIT) {
  let past = [], future = [], lastKey = null;
  return {
    record(state, key = null) {
      if (key !== null && key === lastKey) return false;
      lastKey = key;
      past.push(JSON.stringify(state));
      if (past.length > limit) past.shift();
      future = [];
      return true;
    },
    breakGesture() { lastKey = null; },
    undo(current) {
      if (!past.length) return null;
      future.push(JSON.stringify(current)); lastKey = null;
      return JSON.parse(past.pop());
    },
    redo(current) {
      if (!future.length) return null;
      past.push(JSON.stringify(current)); lastKey = null;
      return JSON.parse(future.pop());
    },
    clear() { past = []; future = []; lastKey = null; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    get size() { return past.length; }
  };
}

// --- Champs d'un élément --------------------------------------------------------------------------------------
const humanize = key => key.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, c => c.toUpperCase());

// Décrit les paramètres d'un type d'élément sous forme de champs prêts à afficher.
// paramLabels / valueLabels : libellés communs (éditeur) ; treeModels : [{ id, label }] pour les silhouettes de sapin.
export function describeParams(type, { paramLabels = {}, valueLabels = {}, treeModels = [] } = {}) {
  const spec = ELEMENT_TYPES[type];
  if (!spec) return [];
  return Object.entries(spec.params).filter(([, rule]) => !['path', 'strokes'].includes(rule.type)).map(([key, rule]) => {
    const field = {
      key, type, kind: rule.type === 'treeModel' ? 'enum' : rule.type,
      label: spec.labels?.[key] ?? paramLabels[key] ?? humanize(key), help: spec.help?.[key] ?? '',
      default: spec.defaults[key]
    };
    if (rule.type === 'number') Object.assign(field, { min: rule.min, max: rule.max, step: rule.step ?? .01, integer: !!rule.integer });
    else if (rule.type === 'enum') field.options = rule.values.map(value => ({ value, label: spec.valueLabels?.[value] ?? valueLabels[value] ?? String(value) }));
    else if (rule.type === 'set') field.options = rule.values.map(value => ({ value, label: spec.valueLabels?.[value] ?? valueLabels[value] ?? String(value) }));
    else if (rule.type === 'treeModel') {
      const list = treeModels.length ? treeModels : [{ id: spec.defaults[key], label: spec.defaults[key] }];
      field.options = list.map(item => ({ value: item.id, label: item.label ?? item.id }));
    }
    return field;
  });
}

// Valeur brute (saisie) bornée selon le champ ; undefined si inutilisable.
export function coerceParam(field, raw) {
  if (field.kind === 'bool') return typeof raw === 'boolean' ? raw : undefined;
  if (field.kind === 'color') return typeof raw === 'string' && HEX.test(raw) ? raw.toLowerCase() : undefined;
  if (field.kind === 'enum') return field.options.some(option => option.value === raw) ? raw : undefined;
  if (field.kind === 'set') return Array.isArray(raw) && raw.every(item => field.options.some(option => option.value === item)) ? field.options.map(option => option.value).filter(value => raw.includes(value)) : undefined;
  if (field.kind === 'colors') return Array.isArray(raw) && raw.length <= 12 && raw.every(item => typeof item === 'string' && HEX.test(item)) ? raw.map(item => item.toLowerCase()) : undefined;
  const number = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
  if (!finite(number)) return undefined;
  const bounded = Math.max(field.min, Math.min(field.max, number));
  return field.integer ? Math.round(bounded) : bounded;
}

export const defaultParams = type => clone(ELEMENT_TYPES[type]?.defaults ?? {});

// Paramètres d'un élément ramenés à ceux que le type connaît, bornés ; le reste reprend les valeurs par défaut.
export function cleanParams(type, params = {}) {
  const spec = ELEMENT_TYPES[type];
  if (!spec) return {};
  const result = defaultParams(type);
  for (const [key, rule] of Object.entries(spec.params)) {
    if (!(key in params)) continue;
    const value = rule.type === 'treeModel' ? (typeof params[key] === 'string' && /^[a-z0-9-]{1,40}$/.test(params[key]) ? params[key] : undefined)
      : coerceParam({ kind: rule.type, ...rule, options: rule.values?.map(v => ({ value: v })) }, params[key]);
    if (value !== undefined) result[key] = value;
  }
  return result;
}

export const isDefaultParams = (type, params) => JSON.stringify(Object.entries(params ?? {}).sort()) === JSON.stringify(Object.entries(defaultParams(type)).sort());

// --- Éléments ----------------------------------------------------------------------------------------------------
export function duplicateElement(element, takenIds, copyLabel = 'copie') {
  const copy = clone(element);
  copy.id = uniqueId(element.id, takenIds);
  copy.name = `${element.name || element.id} (${copyLabel})`.slice(0, 80);
  copy.position = [element.position[0] + .35, element.position[1], element.position[2] + .2];
  return copy;
}

// Générateur pseudo-aléatoire déterministe (mulberry32) : même graine, même dispersion.
export function seededRandom(seed) {
  let a = (Number(seed) || 0) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// n copies de l'élément réparties au hasard dans un rectangle centré sur lui (largeur selon x, profondeur selon z).
export function scatterElements(element, { count = 5, width = 3, depth = 3, seed = 1, takenIds = [], limit = MAX_ELEMENTS } = {}) {
  const taken = new Set(takenIds);
  const room = Math.max(0, limit - taken.size);
  const n = Math.max(0, Math.min(Math.round(count), room, 100));
  const random = seededRandom(seed);
  const hasSeed = !!ELEMENT_TYPES[element.type]?.params.seed;
  const result = [];
  for (let i = 0; i < n; i++) {
    const copy = clone(element);
    copy.id = uniqueId(element.id, taken); taken.add(copy.id);
    copy.name = element.name || element.id;
    copy.position = [element.position[0] + (random() - .5) * width, element.position[1], element.position[2] + (random() - .5) * depth]
      .map(v => Math.round(v * 100) / 100);
    copy.rotation = [element.rotation[0], Math.round(random() * 360), element.rotation[2]];
    const factor = .85 + random() * .3;
    copy.scale = element.scale.map(v => Math.round(v * factor * 100) / 100 || v);
    if (hasSeed) copy.params.seed = Math.floor(random() * 1000);
    result.push(copy);
  }
  return result;
}

// --- Modèles enregistrés (localStorage, local uniquement) ---------------------------------------------------------
export function sanitizePreset(raw) {
  if (!raw || typeof raw !== 'object' || !ELEMENT_TYPES[raw.type]) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '';
  if (!name || typeof raw.id !== 'string' || !/^[a-z0-9-]{1,48}$/.test(raw.id)) return null;
  const size = finite(raw.size) ? Math.max(.4, Math.min(2.5, raw.size)) : 1;
  return { id: raw.id, name, type: raw.type, size, params: cleanParams(raw.type, raw.params) };
}

// Magasin de modèles ; `storage` : tout objet avec getItem/setItem (localStorage, ou un faux en test).
export function createPresetStore(storage, key = PRESETS_KEY) {
  const read = () => {
    try {
      const list = JSON.parse(storage?.getItem(key) ?? '[]');
      return (Array.isArray(list) ? list : []).map(sanitizePreset).filter(Boolean).slice(0, MAX_PRESETS);
    } catch { return []; }
  };
  const write = list => {
    try { storage?.setItem(key, JSON.stringify(list)); return true; } catch { return false; }
  };
  return {
    list: read,
    get: id => read().find(item => item.id === id) ?? null,
    // Enregistre un modèle ; un nom déjà pris est remplacé (même modèle mis à jour). Renvoie le modèle, ou null si plein/invalide.
    save({ name, type, params, size = 1 }) {
      const list = read();
      const label = String(name ?? '').trim().slice(0, 40);
      if (!label || !ELEMENT_TYPES[type]) return null;
      const same = list.find(item => item.name.toLowerCase() === label.toLowerCase() && item.type === type);
      if (!same && list.length >= MAX_PRESETS) return null;
      const entry = sanitizePreset({ id: same?.id ?? uniqueId(label, list.map(item => item.id)), name: label, type, size, params });
      if (!entry) return null;
      write(same ? list.map(item => item === same ? entry : item) : [...list, entry]);
      return entry;
    },
    rename(id, name) {
      const label = String(name ?? '').trim().slice(0, 40);
      const list = read();
      if (!label || !list.some(item => item.id === id)) return false;
      return write(list.map(item => item.id === id ? { ...item, name: label } : item));
    },
    remove(id) {
      const list = read();
      if (!list.some(item => item.id === id)) return false;
      return write(list.filter(item => item.id !== id));
    }
  };
}

// Objets qui pendent sous leur point d'attache : posés à hauteur d'accroche plutôt qu'enfoncés dans le sol.
const HANG_HEIGHT = { wreath: 1.4, stocking: 1.3, icicles: 2.4 };
export const startPosition = type => [0, HANG_HEIGHT[type] ?? 0, type === 'light' ? 1 : -.5];

// Élément prêt à insérer dans une scène à partir d'un modèle.
export function elementFromPreset(preset, takenIds) {
  return {
    id: uniqueId(preset.type, takenIds), type: preset.type, name: preset.name,
    position: startPosition(preset.type), rotation: [0, 0, 0], scale: [preset.size, preset.size, preset.size],
    params: cleanParams(preset.type, preset.params)
  };
}

// --- Réglages de scène -------------------------------------------------------------------------------------------
// Réglages de scène (clé de `settings`) proposés au public : même vocabulaire que l'éditeur complet.
export const SCENE_FIELDS = [
  { key: 'skyMood', kind: 'enum', label: 'Ciel', help: 'Nuit profonde, heure bleue ou crépuscule.', options: [['night', 'Nuit'], ['blueHour', 'Heure bleue'], ['dusk', 'Crépuscule']], default: 'blueHour' },
  { key: 'snow', kind: 'bool', label: 'Chute de neige', help: 'Fait tomber des flocons devant le décor.', default: true },
  { key: 'snowSpeed', kind: 'number', label: 'Vitesse de la neige', help: 'De 0 (presque immobile) à 2 (tempête).', min: 0, max: 2, step: .05, default: 1 },
  { key: 'wind', kind: 'number', label: 'Vent', help: 'Pousse la neige vers la gauche (négatif) ou la droite (positif).', min: -1, max: 1, step: .05, default: 0 },
  { key: 'fog', kind: 'bool', label: 'Brume', help: 'Voile léger au loin.', default: true },
  { key: 'look', kind: 'enum', label: 'Étalonnage', help: 'Ambiance générale des couleurs.', options: [['natural', 'Naturel'], ['cinematic', 'Cinéma'], ['cozy', 'Cosy'], ['frost', 'Givre'], ['vintage', 'Vintage']], default: 'natural' },
  { key: 'exposure', kind: 'number', label: 'Luminosité', help: 'Éclaire ou assombrit toute l’image.', min: .3, max: 2.5, step: .05, default: 1 }
];
export const sceneField = key => SCENE_FIELDS.find(field => field.key === key) ?? null;

// Angles de caméra proposés ; chacun place la caméra autour de la cible [0, 1.2, 0].
export const CAMERA_CHOICES = [
  { id: 'default', label: 'Angle de la scène de base', camera: null },
  { id: 'front', label: 'De face', camera: { position: [0, 2.4, 9], target: [0, 1.2, 0], fov: 40 } },
  { id: 'left', label: 'Trois quarts gauche', camera: { position: [-6, 2.8, 7], target: [0, 1.2, 0], fov: 40 } },
  { id: 'right', label: 'Trois quarts droit', camera: { position: [6, 2.8, 7], target: [0, 1.2, 0], fov: 40 } },
  { id: 'high', label: 'Vue plongeante', camera: { position: [0, 7, 8], target: [0, .8, 0], fov: 42 } },
  { id: 'close', label: 'Gros plan', camera: { position: [2.4, 1.6, 4.2], target: [0, 1, 0], fov: 34 } }
];
export function cameraChoiceOf(camera) {
  if (!camera) return 'default';
  return CAMERA_CHOICES.find(choice => choice.camera && JSON.stringify(choice.camera.position) === JSON.stringify(camera.position) &&
    JSON.stringify(choice.camera.target) === JSON.stringify(camera.target))?.id ?? 'custom';
}
export const cameraForChoice = id => {
  const found = CAMERA_CHOICES.find(choice => choice.id === id);
  return found?.camera ? clone(found.camera) : null;
};

// --- Erreurs de validation en français courant -----------------------------------------------------------------
// errors : SceneDataError.errors ; elements : liste de la scène (pour nommer « éléments[2] »).
export function friendlyErrors(errors, elements = []) {
  const nameOf = index => {
    const el = elements[Number(index)];
    return el ? `« ${el.name || el.id} »` : `n° ${Number(index) + 1}`;
  };
  return (errors ?? []).map(message => {
    let match;
    if ((match = /^éléments\[(\d+)\] : valeur invalide pour « (.+) » ?\./.exec(message))) return `L’élément ${nameOf(match[1])} a une valeur incorrecte pour « ${match[2]} » : corrigez-la ou utilisez « Réinitialiser ».`;
    if ((match = /^éléments\[(\d+)\] : paramètre inconnu « (.+?) » pour (.+)\./.exec(message))) return `L’élément ${nameOf(match[1])} contient un réglage inconnu (« ${match[2]} ») : retirez l’élément et ajoutez-le de nouveau.`;
    if ((match = /^éléments\[(\d+)\] : (?:position|rotation|scale) doit/.exec(message))) return `L’élément ${nameOf(match[1])} a une position, une orientation ou une taille incorrecte.`;
    if ((match = /^éléments\[(\d+)\] : une échelle nulle/.exec(message))) return `L’élément ${nameOf(match[1])} a une taille nulle : il serait invisible. Choisissez une taille supérieure à zéro.`;
    if ((match = /^éléments\[(\d+)\] : id .* en double/.exec(message))) return `Deux éléments portent le même identifiant (${nameOf(match[1])}) : dupliquez l’élément plutôt que de le copier à la main.`;
    if ((match = /^éléments\[(\d+)\] : type inconnu/.exec(message))) return `L’élément ${nameOf(match[1])} est d’un type inconnu : retirez-le.`;
    if ((match = /^éléments\[(\d+)\] : id/.exec(message))) return `L’élément ${nameOf(match[1])} a un identifiant incorrect.`;
    if (/^camera : fov/.test(message)) return 'Le champ de vision de la caméra doit être compris entre 10 et 100 degrés.';
    if (/^camera/.test(message)) return 'L’angle de caméra est incorrect : choisissez-en un autre dans la liste.';
    if (/^label\.fr est requis/.test(message)) return 'Donnez un nom à votre création.';
    if (/^label/.test(message)) return 'Le nom de la création est incorrect.';
    if (/^id .* (invalide|réservé)/.test(message)) return 'Le nom de la création ne permet pas de fabriquer un identifiant valide : utilisez des lettres ou des chiffres.';
    if (/^base/.test(message)) return 'Le décor de départ est inconnu : recommencez avec « Nouvelle création ».';
    if (/^settings/.test(message)) return 'Les réglages de la scène sont incorrects : utilisez « Réinitialiser les réglages ».';
    if (/^format/.test(message)) return 'Cette création a été faite avec une version incompatible de Winterlight.';
    return message;
  });
}

// --- Préférences de la page (localStorage) --------------------------------------------------------------------
export const PREFS_KEY = 'winterlight.creator.prefs.v1';
export const STEP_CHOICES = { fine: .01, normal: .05, large: .25 };
export const DEFAULT_PREFS = Object.freeze({ help: true, compact: false, pinPreview: true, step: 'normal' });

export function sanitizePrefs(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const result = {};
  for (const [key, fallback] of Object.entries(DEFAULT_PREFS)) {
    const value = source[key];
    result[key] = key === 'step' ? (Object.hasOwn(STEP_CHOICES, value) ? value : fallback) : (typeof value === 'boolean' ? value : fallback);
  }
  return result;
}

const readJson = (storage, key) => { try { return JSON.parse(storage?.getItem(key) ?? 'null'); } catch { return null; } };
const writeJson = (storage, key, value) => { try { storage?.setItem(key, JSON.stringify(value)); return !!storage; } catch { return false; } };

export const readPrefs = storage => sanitizePrefs(readJson(storage, PREFS_KEY));
export const writePrefs = (storage, prefs) => writeJson(storage, PREFS_KEY, sanitizePrefs(prefs));

// --- Brouillon récupérable --------------------------------------------------------------------------------------
// Copie de la création en cours : un rechargement ou un retour en arrière ne la perd plus.
export const DRAFT_KEY = 'winterlight.creator.draft.v1';

export function createDraftStore(storage, key = DRAFT_KEY) {
  return {
    save: (draft, existing = false) => writeJson(storage, key, { draft, existing: !!existing }),
    // validate : lève une erreur si la scène relue n'est plus acceptable ; le brouillon est alors ignoré.
    load(validate = () => {}) {
      const entry = readJson(storage, key);
      if (!entry?.draft || !Array.isArray(entry.draft.elements)) return null;
      try { validate(entry.draft); } catch { return null; }
      return { draft: entry.draft, existing: !!entry.existing };
    },
    clear() { try { storage?.removeItem(key); } catch { /* stockage indisponible */ } }
  };
}

// --- Ambiances en un clic -----------------------------------------------------------------------------------------
export const MOODS = [
  { id: 'veillee', label: 'Veillée au chaud', settings: { skyMood: 'blueHour', look: 'cozy', snow: true, snowSpeed: .6, wind: 0, fog: false, exposure: 1.05 } },
  { id: 'nuit', label: 'Nuit silencieuse', settings: { skyMood: 'night', look: 'natural', snow: true, snowSpeed: .35, wind: 0, fog: true, exposure: .95 } },
  { id: 'tempete', label: 'Tempête de neige', settings: { skyMood: 'night', look: 'frost', snow: true, snowSpeed: 1.8, wind: .65, fog: true, exposure: 1 } },
  { id: 'film', label: 'Comme au cinéma', settings: { skyMood: 'dusk', look: 'cinematic', snow: true, snowSpeed: .8, wind: .15, fog: true, exposure: 1 } },
  { id: 'carte', label: 'Vieille carte postale', settings: { skyMood: 'dusk', look: 'vintage', snow: true, snowSpeed: .7, wind: -.1, fog: false, exposure: 1.1 } }
];
export const moodOf = settings => MOODS.find(mood => Object.entries(mood.settings).every(([key, value]) => settings?.[key] === value))?.id ?? null;

// Variante au hasard : listes, couleurs, cases et graine changent ; les dimensions choisies restent.
export function randomizeParams(type, params, random = Math.random) {
  const spec = ELEMENT_TYPES[type];
  if (!spec) return {};
  const result = cleanParams(type, params);
  const pick = list => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  for (const [key, rule] of Object.entries(spec.params)) {
    if (rule.type === 'enum' && key !== 'kind') result[key] = pick(rule.values);
    else if (rule.type === 'color') result[key] = `#${[0, 1, 2].map(() => (48 + Math.floor(random() * 200)).toString(16).padStart(2, '0')).join('')}`;
    else if (key === 'seed') result[key] = Math.floor(random() * 1000);
  }
  return result;
}

// Intervalle minimal entre deux reconstructions de l'aperçu : assez long pour l'anti-rebond de l'application (150 ms),
// et plus espacé quand la scène est chargée.
export const previewInterval = count => Math.min(600, 190 + Math.max(0, count) * 3);

const fold = text => String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
// Recherche dans la liste des éléments, sans tenir compte des accents ni de la casse.
export const matchesQuery = (query, ...texts) => fold(texts.join(' ')).includes(fold(query).trim());
