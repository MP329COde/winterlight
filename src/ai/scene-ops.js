// Modifications d'une scène demandées par une IA (agent intégré ou client MCP).
// Module pur : le même code s'applique au document ouvert dans l'éditeur (annulable) et au fichier sur disque.
import { ELEMENT_TYPES, uniqueId, validateSceneData } from '../scene-data.js';

export const MAX_BATCH = 200;
const TRANSFORMS = ['position', 'rotation', 'scale'];
const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const list = (value, name) => {
  if (!Array.isArray(value) || !value.length) fail(`« ${name} » doit être une liste non vide.`);
  if (value.length > MAX_BATCH) fail(`« ${name} » : ${MAX_BATCH} entrées au plus par appel.`);
  return value;
};

// Les petits modèles envoient souvent des nombres en texte ou un seul nombre pour l'échelle.
function vec(value, key) {
  if (value === undefined) return undefined;
  if (key === 'scale' && Number.isFinite(Number(value)) && !Array.isArray(value)) value = [value, value, value];
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { fail(`${key} : trois nombres attendus.`); } }
  if (!Array.isArray(value) || value.length !== 3 || value.some(v => !Number.isFinite(Number(v)))) fail(`${key} : trois nombres attendus, reçu ${JSON.stringify(value)}.`);
  return value.map(Number);
}

function newElement(spec, taken) {
  const type = ELEMENT_TYPES[spec?.type];
  if (!type) fail(`Type inconnu « ${spec?.type} » (types : ${Object.keys(ELEMENT_TYPES).join(', ')}).`);
  const id = uniqueId(spec.id || spec.name || spec.type, taken);
  taken.push(id);
  const element = { id, type: spec.type, params: { ...type.defaults, ...(spec.params || {}) } };
  for (const key of TRANSFORMS) element[key] = vec(spec[key], key) ?? (key === 'scale' ? [1, 1, 1] : [0, 0, 0]);
  if (spec.name) element.name = String(spec.name);
  if (spec.model) element.model = String(spec.model);
  return element;
}

// Position, rotation, échelle ou nom rangés dans « params » par erreur : remis à leur place.
function hoist(spec) {
  if (!spec?.params) return spec;
  const params = { ...spec.params }, out = { ...spec, params };
  for (const key of [...TRANSFORMS, 'name']) if (params[key] !== undefined) { out[key] ??= params[key]; delete params[key]; }
  // Seul le type « model » prend un fichier de modèle.
  if (out.type && out.type !== 'model') delete out.model;
  return out;
}

// Un petit modèle invente des réglages : ils sont écartés (et signalés) au lieu de faire refuser l'élément.
function knownParams(spec) {
  const type = ELEMENT_TYPES[spec?.type];
  if (!type || !spec.params) return { spec, ignored: [] };
  const params = {}, ignored = [];
  for (const [key, value] of Object.entries(spec.params)) {
    if (Object.hasOwn(type.params, key)) params[key] = value;
    else if (key === 'color' && ['wax', 'paper', 'wood', 'metal'].some(name => Object.hasOwn(type.params, name))) params[['wax', 'paper', 'wood', 'metal'].find(name => Object.hasOwn(type.params, name))] ??= String(value).toLowerCase();
    else if (key !== 'type') ignored.push(key);
  }
  return { spec: { ...spec, params }, ignored };
}

// Chaque opération modifie le brouillon et renvoie { touched: ids, note }.
const OPERATIONS = {
  add_elements(doc, args) {
    // Un élément refusé n'annule pas les autres : il est signalé, à renvoyer seul une fois corrigé.
    const taken = doc.elements.map(item => item.id), fresh = [], refused = [];
    const dropped = new Set(), specs = list(args.elements, 'elements').map(hoist);
    // Premier essai strict ; si rien ne passe, les réglages inventés sont écartés.
    const strict = specs.some(spec => { try { validateSceneData({ ...doc, elements: [...doc.elements, newElement(spec, [...taken])] }); return true; } catch { return false; } });
    for (const raw of specs) {
      const { spec, ignored } = strict ? { spec: raw, ignored: [] } : knownParams(raw);
      try {
        const element = newElement(spec, [...taken]);
        validateSceneData({ ...doc, elements: [...doc.elements, ...fresh, element] });
        fresh.push(element); taken.push(element.id);
        for (const key of ignored) dropped.add(key);
      } catch (error) {
        const known = Object.keys(ELEMENT_TYPES[spec?.type]?.params ?? {}).join(', ');
        if (/paramètre inconnu/.test(error.errors?.join(' ') ?? '') && known && !refused.some(line => line.includes(known))) refused.push(`paramètres de ${spec.type} : ${known}`);
        refused.push(`${spec?.name ?? spec?.id ?? spec?.type ?? '?'} : ${error.errors?.join(' ; ') ?? error.message}`);
      }
    }
    if (!fresh.length) fail(refused.join(' | '));
    doc.elements.push(...fresh);
    const rest = refused.length ? `\nRefusé(s), à corriger et renvoyer seul(s) : ${refused.join(' | ')}` : '';
    const unused = dropped.size ? `\nRéglages inconnus, ignorés : ${[...dropped].join(', ')}.` : '';
    return { touched: fresh.map(item => item.id), note: `${fresh.length} élément(s) ajouté(s) : ${fresh.map(item => item.id).join(', ')}${rest}${unused}` };
  },
  update_elements(doc, args) {
    const touched = [];
    for (const change of list(args.updates, 'updates').map(item => hoist({ ...item, type: undefined }))) {
      const element = doc.elements.find(item => item.id === change?.id);
      if (!element) fail(`Élément « ${change?.id} » introuvable (ids : ${doc.elements.map(item => item.id).join(', ') || 'aucun'}).`);
      for (const key of TRANSFORMS) if (change[key] !== undefined) element[key] = vec(change[key], key);
      if (change.params) element.params = { ...element.params, ...change.params };
      if (change.name !== undefined) element.name = String(change.name);
      if (change.model !== undefined) element.model = String(change.model);
      if (change.hidden !== undefined) element.hidden = !!change.hidden || undefined;
      touched.push(element.id);
    }
    return { touched, note: `${touched.length} élément(s) modifié(s) : ${touched.join(', ')}` };
  },
  remove_elements(doc, args) {
    const ids = new Set(list(args.ids, 'ids'));
    const found = doc.elements.filter(item => ids.has(item.id)).map(item => item.id);
    if (!found.length) fail(`Aucun de ces éléments n’existe : ${[...ids].join(', ')}.`);
    doc.elements = doc.elements.filter(item => !ids.has(item.id));
    return { touched: [], removed: found, note: `${found.length} élément(s) supprimé(s) : ${found.join(', ')}` };
  },
  set_camera(doc, args) {
    doc.camera = { position: vec(args.position, 'position') ?? doc.camera?.position, target: vec(args.target, 'target') ?? doc.camera?.target,
      fov: args.fov === undefined ? doc.camera?.fov ?? 40 : Number(args.fov) };
    if (!doc.camera.position || !doc.camera.target) fail('position et target sont requis pour la première caméra.');
    return { touched: [], note: 'Caméra réglée.' };
  },
  set_scene_settings(doc, args) {
    const settings = args.settings;
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) fail('« settings » doit être un objet.');
    for (const [key, value] of Object.entries(settings)) {
      if (value === null) delete doc.settings[key]; else doc.settings[key] = value;
    }
    return { touched: [], note: `Ambiance réglée : ${Object.keys(settings).join(', ')}.` };
  },
  set_base_objects(doc, args) {
    const hide = args.hide ?? [], show = new Set(args.show ?? []), overrides = args.overrides ?? [];
    doc.remove = [...new Set([...doc.remove, ...hide])].filter(name => !show.has(name));
    for (const change of overrides) {
      if (!change?.target) fail('overrides : « target » manquant.');
      let entry = doc.overrides.find(item => item.target === change.target);
      if (!entry) doc.overrides.push(entry = { target: change.target });
      for (const key of TRANSFORMS) if (change[key] !== undefined) entry[key] = vec(change[key], key);
      if (change.color !== undefined) entry.color = String(change.color);
    }
    return { touched: [], note: `Objets de base : ${hide.length} masqué(s), ${show.size} affiché(s), ${overrides.length} déplacé(s).` };
  }
};

export const SCENE_OPERATIONS = Object.keys(OPERATIONS);

// Applique l'opération à une copie et la valide : la scène d'origine reste intacte en cas d'erreur.
export function applyOperation(doc, name, args = {}) {
  const operation = OPERATIONS[name];
  if (!operation) fail(`Opération inconnue « ${name} ».`);
  const draft = structuredClone(doc);
  draft.settings ??= {}; draft.elements ??= []; draft.remove ??= []; draft.overrides ??= [];
  const result = operation(draft, args);
  return { ...result, doc: validateSceneData(draft) };
}

// Résumé compact pour le modèle : paramètres par défaut omis (contexte économisé).
export function describeScene(doc) {
  const short = element => {
    const defaults = ELEMENT_TYPES[element.type].defaults;
    const params = Object.fromEntries(Object.entries(element.params).filter(([key, value]) => value !== defaults[key]));
    const out = { id: element.id, type: element.type, position: element.position };
    if (element.rotation.some(Boolean)) out.rotation = element.rotation;
    if (element.scale.some(v => v !== 1)) out.scale = element.scale;
    if (Object.keys(params).length) out.params = params;
    if (element.model) out.model = element.model;
    if (element.hidden) out.hidden = true;
    return out;
  };
  return { id: doc.id, base: doc.base, label: doc.label?.fr, camera: doc.camera, settings: doc.settings,
    elements: doc.elements.map(short), remove: doc.remove, overrides: doc.overrides };
}
