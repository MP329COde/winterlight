// Format des scènes décrites en données (content/scenes/<id>.json).
// Module pur : aucune dépendance au DOM ni à WebGL, utilisable par l'application,
// l'éditeur, les outils Node (création de scène, précalcul) et les tests.
//
// Une scène JSON :
//  - surcharge une scène procédurale existante quand son id est celui de la scène
//    (« fireplace », « tree », « photo-3 »…) : éléments ajoutés, masqués ou déplacés ;
//  - ou crée un nouveau fond (id libre) construit sur une base procédurale ou « empty ».

export const SCENE_FORMAT = 1;
export const ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
export const BASE_SCENES = ['fireplace', 'forest', 'tree', 'night', 'photo', 'cabin'];
export const PHOTO_COMPOSITIONS = 16;
// Bases proposées pour un nouveau fond (la scène « photo » regroupe des compositions).
export const NEW_SCENE_BASES = ['fireplace', 'forest', 'tree', 'night', 'cabin', 'empty'];
export const BASE_LABELS = {
  fireplace: 'Intérieur avec cheminée', forest: 'Forêt enneigée', tree: 'Salon avec sapin',
  night: 'Nuit d’hiver en extérieur', cabin: 'Chalet', empty: 'Studio vide'
};
export const MODEL_EXTENSIONS = ['.glb', '.gltf'];
export const TEXTURES = ['none', 'planks', 'stone', 'plaster', 'bark', 'snow', 'fabric', 'wool', 'paper', 'wicker'];

export class SceneDataError extends Error {
  constructor(errors) {
    super(`Scène invalide :\n- ${errors.join('\n- ')}`);
    this.name = 'SceneDataError';
    this.errors = errors;
  }
}

// Id d'une scène procédurale surchargeable (les 16 décors s'adressent par « photo-<n> »).
export function isBaseId(id) {
  if (BASE_SCENES.includes(id) && id !== 'photo') return true;
  const match = /^photo-(\d+)$/.exec(id);
  return !!match && Number(match[1]) < PHOTO_COMPOSITIONS && String(Number(match[1])) === match[1];
}

// Clé de surcharge des réglages courants : la scène, ou la composition du décor.
export function overlayKey(settings) {
  return settings?.scene === 'photo' ? `photo-${settings.photoIndex ?? 0}` : settings?.scene;
}

const color = { type: 'color' };
const num = (min, max, step = .01) => ({ type: 'number', min, max, step });
const int = (min, max) => ({ type: 'number', min, max, step: 1, integer: true });
const bool = { type: 'bool' };
const choice = (...values) => ({ type: 'enum', values });

// Paramètres typés de chaque type d'élément ; l'inspecteur de l'éditeur s'en sert
// pour afficher les champs, la validation pour borner les valeurs.
export const MATERIAL_PARAMS = {
  color, roughness: num(0, 1), metalness: num(0, 1), emissive: color, emissiveIntensity: num(0, 20, .1),
  texture: choice(...TEXTURES), textureRepeat: num(.1, 40, .1), opacity: num(0, 1)
};

export const ELEMENT_TYPES = {
  tree: {
    label: 'Sapin décoré',
    params: {
      model: { type: 'treeModel' }, height: num(.4, 8, .05), palette: choice('classic', 'nordic', 'royal', 'emerald', 'rose'),
      lightColor: choice('warm', 'gold', 'cold', 'multicolor'), bulbs: int(20, 400),
      lights: bool, ornaments: bool, snow: bool
    },
    defaults: { model: 'nordmann', height: 2.4, palette: 'classic', lightColor: 'warm', bulbs: 140, lights: true, ornaments: true, snow: false }
  },
  gift: {
    label: 'Cadeau',
    params: { style: choice('parcel', 'hatbox', 'pouch'), width: num(.05, 2), height: num(.05, 2), depth: num(.05, 2), paper: int(0, 3) },
    defaults: { style: 'parcel', width: .42, height: .3, depth: .36, paper: 0 }
  },
  candle: {
    label: 'Bougie',
    params: { height: num(.04, .8), radius: num(.01, .2, .005), wax: color, lit: bool, flame: num(0, 3, .05) },
    defaults: { height: .24, radius: .04, wax: '#efe6d2', lit: true, flame: 1 }
  },
  light: {
    label: 'Lumière',
    params: { kind: choice('point', 'spot'), color, intensity: num(0, 200, .1), distance: num(0, 60, .1),
      angle: num(.05, 1.5), penumbra: num(0, 1), castShadow: bool },
    defaults: { kind: 'point', color: '#ffc27b', intensity: 6, distance: 8, angle: .6, penumbra: .5, castShadow: false }
  },
  primitive: {
    label: 'Forme simple',
    params: { shape: choice('box', 'sphere', 'cylinder', 'cone', 'plane', 'torus'), ...MATERIAL_PARAMS, castShadow: bool },
    defaults: { shape: 'box', color: '#b8a48c', roughness: .7, metalness: 0, emissive: '#000000', emissiveIntensity: 0,
      texture: 'none', textureRepeat: 1, opacity: 1, castShadow: true }
  },
  model: {
    label: 'Modèle 3D (glTF)',
    params: { overrideMaterial: bool, ...MATERIAL_PARAMS, castShadow: bool },
    defaults: { overrideMaterial: false, color: '#ffffff', roughness: .6, metalness: 0, emissive: '#000000', emissiveIntensity: 0,
      texture: 'none', textureRepeat: 1, opacity: 1, castShadow: true }
  }
};

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const finite = value => typeof value === 'number' && Number.isFinite(value);
const vector = (value, size = 3) => Array.isArray(value) && value.length === size && value.every(finite);
const HEX = /^#[0-9a-f]{6}$/i;

export function validModelPath(path) {
  return typeof path === 'string' && /^content\/models\/[a-z0-9][a-z0-9._-]{0,80}$/i.test(path) &&
    !path.includes('..') && MODEL_EXTENSIONS.some(ext => path.toLowerCase().endsWith(ext));
}

// Borne un paramètre selon sa règle ; renvoie undefined si la valeur est inutilisable.
function cleanParam(rule, value) {
  if (rule.type === 'bool') return typeof value === 'boolean' ? value : undefined;
  if (rule.type === 'color') return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : undefined;
  if (rule.type === 'enum') return rule.values.includes(value) ? value : undefined;
  if (rule.type === 'treeModel') return typeof value === 'string' && /^[a-z0-9-]{1,40}$/.test(value) ? value : undefined;
  if (!finite(value)) return undefined;
  const bounded = Math.max(rule.min, Math.min(rule.max, value));
  return rule.integer ? Math.round(bounded) : bounded;
}

function validateElement(element, index, errors, ids) {
  const where = `éléments[${index}]`;
  if (!isObject(element)) { errors.push(`${where} doit être un objet.`); return null; }
  const type = ELEMENT_TYPES[element.type];
  if (!type) { errors.push(`${where} : type inconnu « ${element.type} » (attendu : ${Object.keys(ELEMENT_TYPES).join(', ')}).`); return null; }
  if (typeof element.id !== 'string' || !ID_PATTERN.test(element.id)) errors.push(`${where} : id « ${element.id} » invalide (minuscules, chiffres et tirets).`);
  else if (ids.has(element.id)) errors.push(`${where} : id « ${element.id} » en double.`);
  else ids.add(element.id);
  const transform = {};
  for (const [key, fallback] of [['position', [0, 0, 0]], ['rotation', [0, 0, 0]], ['scale', [1, 1, 1]]]) {
    if (element[key] === undefined) transform[key] = fallback;
    else if (!vector(element[key])) errors.push(`${where} : ${key} doit être un tableau de trois nombres.`);
    else transform[key] = [...element[key]];
  }
  if (transform.scale && transform.scale.some(v => v === 0)) errors.push(`${where} : une échelle nulle rendrait l’élément invisible.`);
  if (element.params !== undefined && !isObject(element.params)) errors.push(`${where} : params doit être un objet.`);
  const params = { ...type.defaults };
  for (const [key, value] of Object.entries(element.params || {})) {
    const rule = type.params[key];
    if (!rule) { errors.push(`${where} : paramètre inconnu « ${key} » pour ${element.type}.`); continue; }
    const clean = cleanParam(rule, value);
    if (clean === undefined) errors.push(`${where} : valeur invalide pour « ${key} ».`);
    else params[key] = clean;
  }
  const result = { id: element.id, type: element.type, ...transform, params };
  if (typeof element.name === 'string' && element.name.trim()) result.name = element.name.trim().slice(0, 80);
  if (element.type === 'model') {
    if (!validModelPath(element.model)) errors.push(`${where} : modèle « ${element.model} » invalide (fichier .glb ou .gltf dans content/models/).`);
    else result.model = element.model;
  }
  return result;
}

function validateCamera(camera, errors) {
  if (camera === undefined || camera === null) return null;
  if (!isObject(camera) || !vector(camera.position) || !vector(camera.target)) {
    errors.push('camera : position et target doivent être des tableaux de trois nombres.');
    return null;
  }
  const fov = camera.fov === undefined ? 40 : camera.fov;
  if (!finite(fov) || fov < 10 || fov > 100) errors.push('camera : fov doit être compris entre 10 et 100 degrés.');
  return { position: [...camera.position], target: [...camera.target], fov };
}

// Valide et normalise une scène ; lève SceneDataError avec la liste complète des problèmes.
export function validateSceneData(data, { expectedId } = {}) {
  const errors = [];
  if (!isObject(data)) throw new SceneDataError(['le fichier doit contenir un objet JSON.']);
  if (data.format !== SCENE_FORMAT) errors.push(`format ${data.format} non pris en charge (attendu : ${SCENE_FORMAT}).`);
  if (typeof data.id !== 'string' || !ID_PATTERN.test(data.id)) errors.push(`id « ${data.id} » invalide (minuscules, chiffres et tirets, 48 caractères au plus).`);
  else if (expectedId && data.id !== expectedId) errors.push(`id « ${data.id} » différent du nom de fichier « ${expectedId} ».`);
  else if (data.id === 'photo' || data.id === 'empty') errors.push(`id « ${data.id} » réservé.`);
  const overlay = typeof data.id === 'string' && isBaseId(data.id);
  const expectedBase = overlay ? (data.id.startsWith('photo-') ? 'photo' : data.id) : null;
  if (overlay && data.base !== expectedBase) errors.push(`base « ${data.base} » : la surcharge de « ${data.id} » doit avoir la base « ${expectedBase} ».`);
  if (!overlay && !NEW_SCENE_BASES.includes(data.base)) errors.push(`base « ${data.base} » inconnue (attendu : ${NEW_SCENE_BASES.join(', ')}).`);
  const label = {};
  if (data.label !== undefined) {
    if (typeof data.label === 'string') label.fr = data.label;
    else if (isObject(data.label)) {
      for (const [lang, text] of Object.entries(data.label)) {
        if (!/^[a-z]{2}$/.test(lang) || typeof text !== 'string') errors.push(`label.${lang} invalide.`);
        else if (text.trim()) label[lang] = text.trim().slice(0, 80);
      }
    } else errors.push('label doit être un texte ou un objet { fr, en, … }.');
  }
  if (!overlay && !label.fr) errors.push('label.fr est requis pour un nouveau fond.');
  const description = {};
  if (isObject(data.description)) for (const [lang, text] of Object.entries(data.description)) if (typeof text === 'string') description[lang] = text.trim().slice(0, 160);
  if (data.settings !== undefined && !isObject(data.settings)) errors.push('settings doit être un objet.');
  const settings = { ...(data.settings || {}) };
  for (const key of ['scene', 'photoIndex', 'renderMode', 'version']) delete settings[key];
  if (data.elements !== undefined && !Array.isArray(data.elements)) errors.push('elements doit être un tableau.');
  const ids = new Set();
  const elements = (Array.isArray(data.elements) ? data.elements : []).map((element, i) => validateElement(element, i, errors, ids)).filter(Boolean);
  const names = list => Array.isArray(list) && list.every(name => typeof name === 'string' && name.length > 0 && name.length <= 120);
  if (data.remove !== undefined && !names(data.remove)) errors.push('remove doit être une liste de noms d’objets.');
  const overrides = [];
  if (data.overrides !== undefined) {
    if (!Array.isArray(data.overrides)) errors.push('overrides doit être un tableau.');
    else data.overrides.forEach((item, i) => {
      if (!isObject(item) || typeof item.target !== 'string' || !item.target) { errors.push(`overrides[${i}] : target manquant.`); return; }
      const entry = { target: item.target };
      for (const key of ['position', 'rotation', 'scale']) {
        if (item[key] === undefined) continue;
        if (!vector(item[key])) errors.push(`overrides[${i}] : ${key} doit être un tableau de trois nombres.`);
        else entry[key] = [...item[key]];
      }
      overrides.push(entry);
    });
  }
  const camera = validateCamera(data.camera, errors);
  if (errors.length) throw new SceneDataError(errors);
  return {
    format: SCENE_FORMAT, id: data.id, base: data.base, label, ...(Object.keys(description).length ? { description } : {}),
    camera, settings, elements, remove: [...new Set(data.remove || [])], overrides
  };
}

// Scène minimale prête à éditer.
export function createSceneData({ id, base = 'empty', label } = {}) {
  const overlay = isBaseId(id);
  const data = {
    format: SCENE_FORMAT, id, base: overlay ? (id.startsWith('photo-') ? 'photo' : id) : base,
    label: overlay ? {} : { fr: label || id }, camera: null, settings: {}, elements: [], remove: [], overrides: []
  };
  if (base === 'empty' && !overlay) {
    data.camera = { position: [6, 3.2, 8], target: [0, 1.2, 0], fov: 40 };
    data.settings = { skyMood: 'blueHour' };
  }
  return validateSceneData(data);
}

// Écriture stable (ordre des clés constant, diff lisible dans git).
export function serializeSceneData(data) {
  const clean = validateSceneData(data);
  const output = { format: clean.format, id: clean.id, base: clean.base };
  const label = Object.fromEntries(Object.entries(clean.label).filter(([, text]) => text));
  if (Object.keys(label).length) output.label = label;
  if (clean.description) output.description = clean.description;
  if (clean.camera) output.camera = clean.camera;
  if (Object.keys(clean.settings).length) output.settings = clean.settings;
  output.elements = clean.elements;
  if (clean.remove.length) output.remove = clean.remove;
  if (clean.overrides.length) output.overrides = clean.overrides;
  // Vecteurs sur une seule ligne : fichiers courts et diffs lisibles.
  return `${JSON.stringify(output, null, 2).replace(/\[\s+(-?[\d.e+-]+(?:,\s+-?[\d.e+-]+)*)\s+\]/g, (_, inner) => `[${inner.split(/,\s+/).join(', ')}]`)}\n`;
}

// Id libre dérivé d'une base (« sapin », « sapin-2 »…).
export function uniqueId(base, taken) {
  const root = String(base).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'element';
  const used = new Set(taken);
  if (!used.has(root)) return root;
  for (let i = 2; ; i++) if (!used.has(`${root}-${i}`)) return `${root}-${i}`;
}

// Effet d'une surcharge sur les objets de base (pur, pour l'éditeur et les tests) :
// chaque descripteur { name, position, rotation, scale } devient visible/masqué et transformé.
export function applyOverlayToDescriptors(descriptors, data) {
  const removed = new Set(data.remove || []);
  const overrides = new Map((data.overrides || []).map(item => [item.target, item]));
  return descriptors.map(item => {
    const override = overrides.get(item.name);
    return {
      ...item, visible: !removed.has(item.name),
      position: override?.position ?? item.position, rotation: override?.rotation ?? item.rotation, scale: override?.scale ?? item.scale
    };
  });
}

// --- Catalogue de précalcul (content/bake-catalog.json) -----------------------------

export const CATALOG_FORMAT = 1;

export function defaultCatalog(customScenes = []) {
  const variants = BASE_SCENES.filter(scene => scene !== 'photo').map(scene => ({ id: scene, scene, settings: {} }));
  for (let i = 0; i < PHOTO_COMPOSITIONS; i++) variants.push({ id: `photo-${i}`, scene: 'photo', settings: { photoIndex: i } });
  for (const data of customScenes) variants.push({ id: data.id, scene: data.id, settings: {}, label: data.label?.fr });
  return { format: CATALOG_FORMAT, preset: 'final', size: '2560x1440', variants };
}

export function validateCatalog(catalog) {
  if (!isObject(catalog) || catalog.format !== CATALOG_FORMAT || !Array.isArray(catalog.variants)) throw new Error('Catalogue de précalcul invalide.');
  return catalog;
}

// Ajoute (ou met à jour) la variante d'un fond ; renvoie un nouveau catalogue.
export function upsertVariant(catalog, { id, scene = id, settings = {}, label }) {
  validateCatalog(catalog);
  const variant = { id, scene, settings, ...(label ? { label } : {}) };
  const index = catalog.variants.findIndex(item => item.id === id);
  const variants = index < 0 ? [...catalog.variants, variant] : catalog.variants.map((item, i) => i === index ? { ...item, ...variant } : item);
  return { ...catalog, variants };
}

export function removeVariant(catalog, id) {
  validateCatalog(catalog);
  return { ...catalog, variants: catalog.variants.filter(item => item.id !== id && item.scene !== id) };
}
