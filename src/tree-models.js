import * as THREE from 'three';
import catalog from './tree-catalog.json' with { type: 'json' };
import { BUILTIN_TREE_DEFINITIONS, mergeTreeModels } from './tree-model-data.js';

// Modèles intégrés (tree-catalog.json + architecture botanique de tree-model-data.js), puis
// modèles personnalisés de content/trees/<id>.json : un fichier dont l'id est celui d'un
// modèle intégré le remplace. import.meta.env n'existe que sous Vite (absent sous node:test).
const customFiles = import.meta.env
  ? Object.entries(import.meta.glob('/content/trees/*.json', { eager: true, import: 'default' }))
    .map(([path, data]) => [path.split('/').pop().replace(/\.json$/, ''), data])
  : [];

const onError = (id, error) => console.error(`content/trees/${id}.json ignoré : ${error.message}`);

export const TREE_MODELS = mergeTreeModels(BUILTIN_TREE_DEFINITIONS, customFiles, { onError });

// Mise à jour à chaud (éditeur) : remplace les modèles personnalisés par files ([id, JSON brut])
// ou par la liste de GET /__editor/trees (entrées { ...définition, builtin, custom }, invalides
// ignorées). Le tableau exporté est modifié en place : ses importeurs voient le changement.
export function setCustomTrees(files) {
  const entries = files.flatMap(item => {
    if (Array.isArray(item)) return [item];
    if (!item?.custom || item.error) return [];
    const { builtin, custom, ...def } = item;
    return [[def.id, def]];
  });
  TREE_MODELS.splice(0, TREE_MODELS.length, ...mergeTreeModels(BUILTIN_TREE_DEFINITIONS, [...libraryTrees.values(), ...entries], { onError }));
  return TREE_MODELS;
}

export function crownRadius(model, t) {
  const last = model.profile.length - 1;
  const row = THREE.MathUtils.clamp(t, 0, 1) * last;
  const i = Math.floor(row);
  return THREE.MathUtils.lerp(model.profile[i], model.profile[Math.min(i + 1, last)], row - i);
}

// Le détourage conserve ses proportions de face ; le profil mesuré donne du
// relief aux branches et une surface commune aux ombres et aux décorations.
export function createTreeRelief(model, quality) {
  const segments = { low: 8, medium: 16, high: 32 }[quality];
  const geometry = new THREE.PlaneGeometry(1, 1, segments, segments * 2);
  const { position, uv } = geometry.attributes;
  // Vignette de l'atlas : les modèles personnalisés sans case propre reprennent la première.
  const index = Math.max(0, catalog.models.findIndex(item => item.id === model.id));
  const column = index % catalog.columns, row = Math.floor(index / catalog.columns);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = uv.getY(i);
    const r = crownRadius(model, y);
    position.setXYZ(i, x, y, .72 * Math.sqrt(Math.max(0, r*r - x*x)));
    uv.setXY(i, (column + uv.getX(i)) / catalog.columns, 1 - (row + 1 - y) / catalog.rows);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Sapins des créations installées depuis la bibliothèque : ajoutés aux modèles personnalisés, et
// conservés quand l'éditeur recharge les siens (setCustomTrees).
const libraryTrees = new Map();
export function addLibraryTrees(definitions) {
  const entries = definitions.filter(def => def && typeof def.id === 'string').map(def => [def.id, def]);
  if (!entries.length) return TREE_MODELS;
  for (const [id, def] of entries) libraryTrees.set(id, [id, def]);
  TREE_MODELS.splice(0, TREE_MODELS.length, ...mergeTreeModels(BUILTIN_TREE_DEFINITIONS, [...customFiles, ...libraryTrees.values()], { onError }));
  return TREE_MODELS;
}
