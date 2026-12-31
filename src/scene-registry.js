// Registre des scènes décrites en données (content/scenes/*.json).
// Dans l'application (Vite), les fichiers sont inclus à la compilation ; sous Node
// (outils de précalcul, tests), ils sont lus sur le disque. L'éditeur y enregistre
// en direct la scène en cours d'édition.
import { BASE_SCENES, isBaseId, overlayKey, validateSceneData } from './scene-data.js';

export const SCENES = [...BASE_SCENES];
const scenes = new Map();
const listeners = new Set();

function load() {
  // import.meta.env n'existe que sous Vite : la branche Node n'est jamais incluse côté navigateur.
  if (import.meta.env) {
    const files = import.meta.glob('/content/scenes/*.json', { eager: true, import: 'default' });
    return Object.entries(files).map(([path, data]) => [path.split('/').pop().replace(/\.json$/, ''), data]);
  }
  const node = globalThis.process?.getBuiltinModule?.('node:fs');
  const path = globalThis.process?.getBuiltinModule?.('node:path');
  if (!node || !path) return [];
  const dir = path.join(globalThis.process.env.WINTERLIGHT_CONTENT_DIR || path.join(globalThis.process.cwd(), 'content'), 'scenes');
  if (!node.existsSync(dir)) return [];
  return node.readdirSync(dir).filter(name => name.endsWith('.json'))
    .map(name => [name.slice(0, -5), JSON.parse(node.readFileSync(path.join(dir, name), 'utf8'))]);
}

// Fonds livrés avec l'application, à distinguer des créations ajoutées ensuite.
const shipped = new Set();
export const isShippedScene = id => shipped.has(id);
for (const [id, raw] of load()) {
  try { shipped.add(registerScene(raw, { expectedId: id, silent: true }).id); }
  catch (error) { console.error(`content/scenes/${id}.json ignoré : ${error.message}`); }
}

export function registerScene(raw, { expectedId, silent = false } = {}) {
  const data = validateSceneData(raw, { expectedId });
  scenes.set(data.id, data);
  if (!isBaseId(data.id) && !SCENES.includes(data.id)) SCENES.push(data.id);
  if (!silent) listeners.forEach(listener => listener(data.id));
  return data;
}

export function unregisterScene(id) {
  scenes.delete(id);
  const index = SCENES.indexOf(id);
  if (index >= BASE_SCENES.length) SCENES.splice(index, 1);
  listeners.forEach(listener => listener(id));
}

export function onSceneChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }

export const sceneData = id => scenes.get(id) ?? null;
// Données appliquées pour des réglages : la surcharge de la scène (ou du décor) courante.
export const sceneDataFor = settings => scenes.get(overlayKey(settings)) ?? null;
export const customScenes = () => [...scenes.values()].filter(data => !isBaseId(data.id));
export const isCustomScene = id => scenes.has(id) && !isBaseId(id);
// Base procédurale d'une scène (une scène personnalisée réutilise une base existante ou « empty »).
export const sceneBase = id => isCustomScene(id) ? scenes.get(id).base : id;

export function sceneLabel(data, language = 'fr') {
  return data?.label?.[language] || data?.label?.fr || data?.id || '';
}
