// Copier-coller, groupes, alignement et répartition : calculs purs sur les éléments, sans DOM ni three.
import { uniqueId } from '../scene-data.js';

export const CLIPBOARD_KEY = 'winterlight.editor.clipboard';
const round = value => Math.round(value * 1000) / 1000 || 0;

export function writeClipboard(storage, elements) {
  storage.setItem(CLIPBOARD_KEY, JSON.stringify({ elements }));
}
export function readClipboard(storage) {
  try { const { elements } = JSON.parse(storage.getItem(CLIPBOARD_KEY)); return Array.isArray(elements) ? elements : []; }
  catch { return []; }
}

// Copies prêtes à coller : identifiants libres, groupes renouvelés, décalées si la place est déjà prise.
export function pasteCopies(existing, copied, offset = .4) {
  const taken = existing.map(item => item.id), groups = new Map();
  const occupied = item => existing.some(other => other.type === item.type && other.position.every((value, i) => Math.abs(value - item.position[i]) < .01));
  const shift = copied.some(occupied) ? offset : 0;
  return copied.map(source => {
    const copy = structuredClone(source);
    copy.id = uniqueId(source.id, taken); taken.push(copy.id);
    copy.position = [round(source.position[0] + shift), source.position[1], round(source.position[2] + shift)];
    delete copy.locked;
    if (copy.group) {
      if (!groups.has(copy.group)) groups.set(copy.group, freeGroup([...existing, ...[...groups.values()].map(group => ({ group }))]));
      copy.group = groups.get(copy.group);
    }
    return copy;
  });
}

export function freeGroup(elements) {
  return uniqueId('groupe', elements.map(item => item.group).filter(Boolean));
}

// Identifiants des éléments du même groupe (l'élément seul s'il n'en a pas).
export function groupMembers(elements, id) {
  const element = elements.find(item => item.id === id);
  if (!element?.group) return [id];
  return elements.filter(item => item.group === element.group).map(item => item.id);
}

const AXES = { x: 0, y: 1, z: 2 };

// items : [{ id, position, min, max }] (boîte réelle). Rend { id: nouvelle position } des éléments déplacés.
// edge : 'min', 'center' ou 'max' ; en hauteur, 'min' aligne les bases.
export function alignMoves(items, axis, edge) {
  const i = AXES[axis];
  if (items.length < 2) return {};
  const at = item => edge === 'min' ? item.min[i] : edge === 'max' ? item.max[i] : (item.min[i] + item.max[i]) / 2;
  const values = items.map(at);
  const target = edge === 'min' ? Math.min(...values) : edge === 'max' ? Math.max(...values) : values.reduce((sum, v) => sum + v, 0) / values.length;
  return Object.fromEntries(items.map(item => {
    const position = [...item.position];
    position[i] = round(position[i] + target - at(item));
    return [item.id, position];
  }));
}

// Centres également espacés entre les deux extrêmes.
export function distributeMoves(items, axis) {
  const i = AXES[axis];
  if (items.length < 3) return {};
  const centre = item => (item.min[i] + item.max[i]) / 2;
  const sorted = [...items].sort((a, b) => centre(a) - centre(b));
  const step = (centre(sorted.at(-1)) - centre(sorted[0])) / (sorted.length - 1);
  return Object.fromEntries(sorted.map((item, n) => {
    const position = [...item.position];
    position[i] = round(position[i] + centre(sorted[0]) + step * n - centre(item));
    return [item.id, position];
  }));
}

// Objet de l'Atelier 3D fait des formes simples choisies : mêmes tailles et couleurs, origine au pied.
// Rend null si aucune forme simple n'est dans la liste.
export function recipeFromElements(elements, { id, name }) {
  const shapes = elements.filter(element => element.type === 'primitive');
  if (!shapes.length) return null;
  const xs = shapes.map(e => e.position[0]), zs = shapes.map(e => e.position[2]);
  const origin = [(Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...shapes.map(e => e.position[1] - Math.abs(e.scale[1]) / 2)), (Math.min(...zs) + Math.max(...zs)) / 2];
  return {
    id, name: { fr: name },
    parts: shapes.map(({ params, position, rotation, scale }) => ({
      shape: params.shape, size: scale.map(value => round(Math.abs(value))), position: position.map((value, i) => round(value - origin[i])), rotation: [...rotation],
      color: params.color, roughness: params.roughness, metalness: params.metalness,
      emissive: params.emissive, emissiveIntensity: params.emissiveIntensity, opacity: Math.max(.05, params.opacity)
    }))
  };
}
