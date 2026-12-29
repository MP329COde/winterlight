// Catalogue : les variantes d'une même forme sont réunies sur une carte ; favoris et récents.
export const shapeKey = model => `${model.type}|${model.label}`;

export function groupShapes(models) {
  const shapes = new Map();
  for (const model of models) {
    const key = shapeKey(model);
    if (!shapes.has(key)) shapes.set(key, { key, category: model.category, label: model.label, variants: [] });
    shapes.get(key).variants.push(model);
  }
  return [...shapes.values()];
}

const PALETTES = { classic: '#a3131d', nordic: '#dfe8ee', royal: '#2448a8', emerald: '#1f7a5a', rose: '#e3a7b5' };
const LIGHTS = { warm: '#ffc46b', gold: '#e8b93c', cold: '#cfe4ff', ice: '#9fd8ff', multicolor: '#7bc86c', candy: '#e05565', forest: '#6f9f4f', sunset: '#e8763c', heritage: '#c98d4a' };
// Couleur de la pastille d'une variante, quand ses réglages en disent une.
export function swatchOf({ params = {} }) {
  const color = [params.color, params.paper, params.paint, params.colors?.[0]].find(value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value));
  return color ?? PALETTES[params.palette] ?? PALETTES[params.ornamentPalette] ?? LIGHTS[params.lightColor] ?? null;
}

const read = (storage, key) => { try { const list = JSON.parse(storage.getItem(key)); return Array.isArray(list) ? list.filter(item => typeof item === 'string') : []; } catch { return []; } };
const write = (storage, key, list) => { try { storage.setItem(key, JSON.stringify(list)); } catch { /* stockage indisponible */ } };
export function createMarks(storage, name, max = 200) {
  const key = `winterlight.editor.${name}`;
  return {
    list: () => read(storage, key),
    has: id => read(storage, key).includes(id),
    toggle(id) { const list = read(storage, key); write(storage, key, list.includes(id) ? list.filter(item => item !== id) : [id, ...list].slice(0, max)); },
    push(id) { write(storage, key, [id, ...read(storage, key).filter(item => item !== id)].slice(0, max)); }
  };
}
