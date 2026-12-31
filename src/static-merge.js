import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Fusion des maillages immobiles d'un groupe, pour le rendu allégé (télé, téléphone).
//
// Un petit décor lointain (la cabane vue par la fenêtre compte plus de 150 appels de dessin) coûte
// presque tout son prix en appels : chaque appel coûte du temps de processeur côté navigateur, quelle que soit
// la taille de l'objet. Les maillages d'un même groupe qui partagent matériau et réglages d'ombre sont donc
// assemblés en un seul, positionné dans le repère du groupe. Un maillage à plusieurs matériaux (un rondin :
// écorce et deux bouts) est découpé par matériau avant l'assemblage.
//
// Ne sont jamais fusionnés : maillages nommés (adressables par l'éditeur et les données de scène),
// instanciés, à morphes ou squelette, transparents, ou animés par un rappel avant rendu.
// L'appelant ne fusionne que des décors dont les transformations ne changent pas après la construction.
const noRender = THREE.Object3D.prototype.onBeforeRender;
const noAfterRender = THREE.Object3D.prototype.onAfterRender;

function visibleChain(object, root) {
  for (let node = object; node && node !== root.parent; node = node.parent) if (!node.visible) return false;
  return true;
}

// Un maillage est écarté s'il est lui-même, ou un de ses ancêtres jusqu'à la racine, dans skip.
function skipped(object, root, skip) {
  // userData.moving : pièce qui s'ouvre après la construction (vantail, volet).
  for (let node = object; node && node !== root.parent; node = node.parent) if (skip?.has(node) || node.userData.moving) return true;
  return false;
}

// Part d'un maillage portée par un seul matériau : [début, nombre d'indices] dans sa géométrie indexée.
function slices(mesh) {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const geometry = mesh.geometry;
  if (!Array.isArray(mesh.material)) return [{ material: mesh.material, start: 0, count: geometry.index ? geometry.index.count : geometry.attributes.position.count }];
  return geometry.groups.map(group => ({ material: materials[group.materialIndex], start: group.start, count: group.count }));
}

function slice(geometry, start, count) {
  const part = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'color']) if (geometry.attributes[name]) part.setAttribute(name, geometry.attributes[name].clone());
  if (geometry.index) part.setIndex(Array.from(geometry.index.array.subarray(start, start + count)));
  else if (start !== 0 || count !== geometry.attributes.position.count) return null;
  // Géométrie non indexée : indices séquentiels, pour que toutes les parties aient le même format à la fusion.
  else part.setIndex(Array.from({ length: count }, (_, i) => i));
  return part;
}

// skip : nœuds écartés avec leurs descendants ; keep : nœuds écartés seuls (un maillage qui porte une pièce mobile).
export function mergeStaticMeshes(root, { skip, keep } = {}) {
  if (!root) return 0;
  root.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map(), sources = [];
  root.traverse(object => {
    if (!object.isMesh || object.isInstancedMesh || object.isSkinnedMesh || object.name || !object.material) return;
    if (object.geometry.morphAttributes?.position || !object.geometry.attributes.normal || !visibleChain(object, root)) return;
    // Un maillage qui en porte un autre reste à part : le retirer emporterait ce qu'il porte.
    if (object.children.length || keep?.has(object) || skipped(object, root, skip)) return;
    if (object.onBeforeRender !== noRender || object.onAfterRender !== noAfterRender) return;
    const parts = slices(object);
    // Transparents exclus : leur tri en profondeur se fait objet par objet.
    if (!parts.length || parts.some(part => !part.material || part.material.transparent)) return;
    const matrix = new THREE.Matrix4().multiplyMatrices(inverse, object.matrixWorld);
    const items = [];
    for (const part of parts) {
      const geometry = slice(object.geometry, part.start, part.count);
      if (!geometry) return;
      geometry.applyMatrix4(matrix);
      items.push({ geometry, material: part.material });
    }
    sources.push(object);
    for (const item of items) {
      const key = [item.material.uuid, object.castShadow, object.receiveShadow, object.renderOrder,
        object.frustumCulled, object.layers.mask, !!object.userData.noAO].join('|');
      if (!buckets.has(key)) buckets.set(key, { object, material: item.material, geometries: [] });
      buckets.get(key).geometries.push(item.geometry);
    }
  });
  if (!sources.length) return 0;
  // Tout ou rien : si un lot ne s'assemble pas, la scène reste telle quelle (sinon les maillages seraient en double).
  const created = [];
  const abort = () => { created.forEach(mesh => mesh.geometry.dispose()); return 0; };
  for (const { object, material, geometries } of buckets.values()) {
    // Attributs communs à tous ; les parties sont toujours indexées.
    const names = ['position', 'normal', 'uv', 'color'].filter(name => geometries.every(geometry => geometry.attributes[name]));
    for (const geometry of geometries) for (const name of Object.keys(geometry.attributes)) if (!names.includes(name)) geometry.deleteAttribute(name);
    let merged = null;
    try { merged = mergeGeometries(geometries); } catch { merged = null; }
    geometries.forEach(geometry => geometry.dispose());
    if (!merged) return abort();
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = object.castShadow; mesh.receiveShadow = object.receiveShadow;
    mesh.renderOrder = object.renderOrder; mesh.frustumCulled = object.frustumCulled;
    mesh.layers.mask = object.layers.mask;
    mesh.userData.noAO = object.userData.noAO;
    created.push(mesh);
  }
  root.add(...created);
  for (const source of sources) { source.removeFromParent(); source.geometry.dispose(); }
  return sources.length - created.length;
}
