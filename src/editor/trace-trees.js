// Arbres à la silhouette de la photo, générés par ez-tree (MIT, chargé à la demande) et enregistrés comme
// modèles glTF de 10 m : bouleaux et arbres nus sans feuilles, pins à tronc dégagé givrés.
import * as THREE from 'three';
import { api } from './api.js';

export const TREE_HEIGHT = 10;
const PRESETS = {
  birch: { preset: 'Aspen Medium', bark: '#d8d5cd', leaves: 0, seed: 21 },
  baretree: { preset: 'Oak Medium', bark: '#4a3d33', leaves: 0, seed: 7 },
  pine: { preset: 'Pine Medium', bark: '#6b4a37', leaves: null, tint: '#dfe8ea', seed: 13 }
};
export const TREE_SPECIES = Object.keys(PRESETS);

// Givre : la texture des aiguilles est blanchie vers le haut de chaque rameau, sa découpe reste.
function frosted(map) {
  const { image } = map, made = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
  const context = made.getContext('2d');
  context.drawImage(image, 0, 0);
  context.globalCompositeOperation = 'source-atop';
  const snow = context.createLinearGradient(0, 0, 0, made.height);
  snow.addColorStop(0, 'rgba(236,243,252,.85)'); snow.addColorStop(.55, 'rgba(226,235,248,.55)'); snow.addColorStop(1, 'rgba(214,226,240,.2)');
  context.fillStyle = snow;
  context.fillRect(0, 0, made.width, made.height);
  const texture = map.clone();
  texture.source = new THREE.Source(made);
  texture.needsUpdate = true;
  return texture;
}

async function generate(kind) {
  const [{ Tree }, { GLTFExporter }] = await Promise.all([import('@dgreenheck/ez-tree'), import('three/addons/exporters/GLTFExporter.js')]);
  const spec = PRESETS[kind], tree = new Tree();
  tree.loadPreset(spec.preset);
  tree.options.seed = spec.seed;
  if (spec.leaves === 0) tree.options.leaves.count = 0;
  tree.generate();
  // Les textures de la bibliothèque arrivent après coup : on attend qu'elles aient une image.
  const materials = [];
  tree.traverse(part => { if (part.isMesh) materials.push(part.material); });
  for (let i = 0; i < 40 && materials.some(m => m.map && !m.map.image?.width); i++) await new Promise(resolve => setTimeout(resolve, 100));
  const holder = new THREE.Group();
  tree.traverse(part => {
    if (!part.isMesh || !part.geometry.attributes.position?.count) return;
    const leaf = !!part.material.alphaTest;
    // Arbre d'hiver : aucune feuille.
    if (leaf && spec.leaves === 0) return;
    const material = new THREE.MeshStandardMaterial({ color: leaf ? spec.tint ?? '#8fa39a' : spec.bark, roughness: .9,
      map: part.material.map?.image?.width ? (leaf ? frosted(part.material.map) : part.material.map) : null, alphaTest: leaf ? .5 : 0, side: leaf ? THREE.DoubleSide : THREE.FrontSide });
    holder.add(new THREE.Mesh(part.geometry, material));
  });
  const size = new THREE.Box3().setFromObject(holder).getSize(new THREE.Vector3());
  holder.scale.setScalar(TREE_HEIGHT / (size.y || TREE_HEIGHT));
  const root = new THREE.Group();
  root.add(holder);
  const bytes = await new GLTFExporter().parseAsync(root, { binary: true, maxTextureSize: 512 });
  return new File([bytes], `arbre-photo-${kind}-3.glb`, { type: 'model/gltf-binary' });
}

// Un modèle par essence demandée, réutilisé d'une construction à l'autre.
export async function treeModels(kinds) {
  const known = await api.listModels().catch(() => []), paths = {};
  for (const kind of new Set(kinds.filter(kind => PRESETS[kind]))) {
    const found = known.map(item => item.path ?? item).find(path => String(path).endsWith(`arbre-photo-${kind}-3.glb`));
    paths[kind] = found ?? (await api.uploadModel(await generate(kind))).path;
  }
  return paths;
}
