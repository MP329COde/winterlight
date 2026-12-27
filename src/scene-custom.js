// Personnalisation du décor faite dans l'application, sans éditeur : réglages d'éléments, éléments ajoutés,
// objets masqués, recolorés, déplacés ou retexturés, scène par scène. Module pur (ni DOM ni three). Rien de changé ({}) laisse
// chaque scène exactement comme elle a été composée.
import { ELEMENT_TYPES, TEXTURES, cleanElementParams, overlayKey, validTarget } from './scene-data.js';

export const MAX_ADDED = 40, MAX_EDITS = 80, MAX_SCENES = 48, MAX_OBJECTS = 80;
const HEX = /^#[0-9a-f]{6}$/i, ID = /^[a-z0-9][a-z0-9-]{0,47}$/, SCENE = /^[a-z0-9-]{1,64}$/;
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const round = value => Math.round(value * 1000) / 1000 || 0;
const vector = (value, limit) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite) ? value.map(v => round(Math.max(-limit, Math.min(limit, v)))) : null;
const scaleOf = value => Number.isFinite(value) ? round(Math.max(.1, Math.min(6, value))) : 1;
const turnOf = value => Number.isFinite(value) ? round(Math.max(-180, Math.min(180, value))) : 0;

// Une retouche garde seulement ce qui change. Les paramètres sont revérifiés à l'application, quand le
// type de l'élément est connu ; ici, leur volume et leurs valeurs sont bornés.
function cleanEdit(edit) {
  if (!plain(edit)) return null;
  const out = {};
  if (edit.hidden === true) out.hidden = true;
  if (plain(edit.params)) {
    const params = Object.fromEntries(Object.entries(edit.params).filter(([key, value]) => /^[a-zA-Z]{1,32}$/.test(key) && value !== undefined && JSON.stringify(value).length < 4000).slice(0, 80));
    if (Object.keys(params).length) out.params = structuredClone(params);
  }
  const offset = vector(edit.offset, 40);
  if (offset?.some(v => v)) out.offset = offset;
  if (scaleOf(edit.scale ?? 1) !== 1) out.scale = scaleOf(edit.scale);
  if (turnOf(edit.turn)) out.turn = turnOf(edit.turn);
  return Object.keys(out).length ? out : null;
}

function cleanAdded(element, taken) {
  if (!plain(element) || !Object.hasOwn(ELEMENT_TYPES, element.type) || element.type === 'model') return null;
  const position = vector(element.position, 80);
  if (!position || typeof element.id !== 'string' || !ID.test(element.id) || taken.has(element.id)) return null;
  taken.add(element.id);
  const size = scaleOf(element.scale?.[0] ?? 1);
  return { id: element.id, type: element.type, position, rotation: [0, turnOf(element.rotation?.[1]), 0], scale: [size, size, size],
    params: { ...structuredClone(ELEMENT_TYPES[element.type].defaults), ...cleanElementParams(element.type, element.params) } };
}

function cleanScene(input) {
  if (!plain(input)) return null;
  const out = {};
  const edits = Object.fromEntries(Object.entries(plain(input.edits) ? input.edits : {}).filter(([id]) => ID.test(id)).slice(0, MAX_EDITS)
    .map(([id, edit]) => [id, cleanEdit(edit)]).filter(([, edit]) => edit));
  if (Object.keys(edits).length) out.edits = edits;
  const taken = new Set(), added = (Array.isArray(input.added) ? input.added : []).slice(0, MAX_ADDED).map(element => cleanAdded(element, taken)).filter(Boolean);
  if (added.length) out.added = added;
  // Objets du décor : masqués, recolorés, rendus unis (sans texture), matière, place, taille, orientation.
  const objects = Object.fromEntries(Object.entries(plain(input.objects) ? input.objects : {}).filter(([name]) => name.length < 120 && validTarget(name)).slice(0, MAX_OBJECTS)
    .map(([name, item]) => {
      const clean = {};
      if (item?.hidden === true) clean.hidden = true;
      if (typeof item?.color === 'string' && HEX.test(item.color)) clean.color = item.color.toLowerCase();
      if (item?.plain === true) clean.plain = true;
      if (item?.texture !== 'none' && TEXTURES.includes(item?.texture)) {
        clean.texture = item.texture;
        if (Number.isFinite(item.repeat)) clean.repeat = round(Math.max(.1, Math.min(40, item.repeat)));
      }
      for (const key of ['roughness', 'metalness']) if (Number.isFinite(item?.[key])) clean[key] = round(Math.max(0, Math.min(1, item[key])));
      const offset = vector(item?.offset, 40);
      if (offset?.some(v => v)) clean.offset = offset;
      if (scaleOf(item?.scale ?? 1) !== 1) clean.scale = scaleOf(item.scale);
      if (turnOf(item?.turn)) clean.turn = turnOf(item.turn);
      return [name, clean];
    }).filter(([, item]) => Object.keys(item).length));
  if (Object.keys(objects).length) out.objects = objects;
  return Object.keys(out).length ? out : null;
}

export function sanitizeSceneCustom(input) {
  if (!plain(input)) return {};
  return Object.fromEntries(Object.keys(input).sort().filter(key => SCENE.test(key)).slice(0, MAX_SCENES)
    .map(key => [key, cleanScene(input[key])]).filter(([, scene]) => scene));
}

export const customOf = settings => settings?.sceneCustom?.[overlayKey(settings)] ?? {};
export function withCustom(sceneCustom, settings, change) {
  const key = overlayKey(settings), scene = structuredClone(sceneCustom?.[key] ?? {});
  scene.edits ??= {}; scene.added ??= []; scene.objects ??= {};
  change(scene);
  return sanitizeSceneCustom({ ...sceneCustom, [key]: scene });
}
export const withoutScene = (sceneCustom, settings) => Object.fromEntries(Object.entries(sceneCustom ?? {}).filter(([key]) => key !== overlayKey(settings)));

export function uniqueAddedId(type, elements) {
  const taken = new Set(elements.map(element => element.id));
  let n = 1;
  while (taken.has(`mon-${type}-${n}`)) n++;
  return `mon-${type}-${n}`;
}

// Élément tel qu'il sera dessiné : retouche appliquée par-dessus sa version d'origine.
export function editedElement(element, edit) {
  if (!edit) return element;
  return {
    ...element,
    hidden: edit.hidden === true ? true : element.hidden,
    position: edit.offset ? element.position.map((v, i) => round(v + edit.offset[i])) : element.position,
    rotation: edit.turn ? [element.rotation[0], element.rotation[1] + edit.turn, element.rotation[2]] : element.rotation,
    scale: edit.scale ? element.scale.map(v => round(v * edit.scale)) : element.scale,
    params: edit.params ? { ...element.params, ...cleanElementParams(element.type, edit.params) } : element.params
  };
}

// Données de scène (fichier content/scenes ou null) complétées par la personnalisation.
export function customizedData(data, settings) {
  const custom = settings?.sceneCustom?.[overlayKey(settings)];
  if (!custom) return data;
  const base = data ?? { elements: [], remove: [], overrides: [], hiddenBase: [], camera: null, settings: {} };
  const own = new Set((base.elements ?? []).map(element => element.id));
  const elements = [...(base.elements ?? []), ...(custom.added ?? []).filter(element => !own.has(element.id))]
    .map(element => editedElement(element, custom.edits?.[element.id]));
  const objects = Object.entries(custom.objects ?? {});
  return { ...base, elements,
    remove: [...(base.remove ?? []), ...objects.filter(([, item]) => item.hidden).map(([name]) => name)],
    // Apparence et place des objets gardés : appliquées par scene-overlay.js.
    looks: Object.fromEntries(objects.filter(([, item]) => !item.hidden).map(([name, { hidden, ...look }]) => [name, look])) };
}
