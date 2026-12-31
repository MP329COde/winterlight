import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ELEMENT_TYPES, validateSceneData } from '../src/scene-data.js';
import { createSceneOverlay } from '../src/scene-overlay.js';
import { defaults } from '../src/settings.js';
import { mergeElement, sampleTimes } from '../src/element-merge.js';

// Textures factices : chaque demande renvoie un objet vide ou nul, suffisant pour construire la géométrie.
const textures = new Proxy({}, { get: (_, name) => name === 'pbr' ? () => ({}) : () => null });
const settings = defaults;

function metrics(object) {
  let meshes = 0, triangles = 0;
  object.traverse(node => {
    if (!node.isMesh) return;
    const geometry = node.geometry;
    if (Array.isArray(node.material)) {
      meshes += geometry.groups.length;
      triangles += geometry.groups.reduce((sum, group) => sum + group.count, 0) / 3;
    } else {
      meshes += 1;
      triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
    }
  });
  return { meshes, triangles };
}

function boxAt(built, time) {
  built.animate?.(time, settings);
  built.object.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(built.object, true);
}

function assertSameBox(a, b, label) {
  for (const key of ['min', 'max']) for (const axis of ['x', 'y', 'z']) {
    assert.ok(Math.abs(a[key][axis] - b[key][axis]) < 1e-3, `${label} ${key}.${axis} ${a[key][axis]} ${b[key][axis]}`);
  }
}

// Construit un élément seul (hors éditeur la fusion est automatique : on passe par l'éditeur pour la mesurer ici).
function buildElement(type, params) {
  const data = validateSceneData({ format: 1, id: 'essai', base: 'empty', label: { fr: 'Essai' }, elements: [{ id: 'e', type, params }] });
  const overlay = createSceneOverlay(new THREE.Scene(), { textures, settings, data, editor: true });
  return overlay.items.get('e').built;
}

function checkMerge(type, params, label) {
  const built = buildElement(type, params);
  const beforeBox = [boxAt(built, 0), boxAt(built, 7.3)];
  const before = metrics(built.object);
  const saved = mergeElement(built, { settings });
  const afterBox = [boxAt(built, 0), boxAt(built, 7.3)];
  const after = metrics(built.object);
  assertSameBox(beforeBox[0], afterBox[0], `${label} t=0`);
  assertSameBox(beforeBox[1], afterBox[1], `${label} t=7.3`);
  assert.equal(after.triangles, before.triangles, `${label} triangles`);
  assert.ok(after.meshes <= before.meshes, `${label} maillages ${after.meshes} > ${before.meshes}`);
  assert.equal(before.meshes - after.meshes >= saved, true, `${label} économies annoncées`);
  built.dispose?.();
}

const excluded = ['light', 'primitive', 'model', 'gift', 'conifer', 'tree', 'decorcopy', 'river', 'icelake'];
const admissible = Object.keys(ELEMENT_TYPES).filter(type => {
  if (excluded.includes(type)) return false;
  const built = buildElement(type, ELEMENT_TYPES[type].defaults);
  // Le terrain n’a pas de géométrie propre : il déforme le sol de la scène.
  return !built.place && !built.apply && !built.ready && !built.ground;
});

test('la liste des types fusionnables n’est pas vide', () => {
  assert.ok(admissible.length > 10, admissible.join(', '));
});

test('fusion : boîte, triangles et nombre de maillages identiques, types par défaut', () => {
  for (const type of admissible) checkMerge(type, ELEMENT_TYPES[type].defaults, `${type} (défaut)`);
});

test('fusion : chaque valeur du paramètre item, boîte et triangles identiques', () => {
  for (const type of admissible) {
    const item = ELEMENT_TYPES[type].params.item;
    if (!item?.values) continue;
    for (const value of item.values) checkMerge(type, { ...ELEMENT_TYPES[type].defaults, item: value }, `${type}/${value}`);
  }
});

test('les instants d’échantillonnage sont irréguliers, espacés de plus de 1 s, et couvrent 0 à 120 s', () => {
  const times = sampleTimes();
  assert.equal(times.length, 60);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] > 1, `${times[i - 1]} ${times[i]}`);
  assert.ok(times[0] < 2 && times.at(-1) > 118);
});

test('une pièce qui ne bouge que 3 s toutes les 14 s n’est pas fusionnée', () => {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial();
  const still = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material); group.add(still);
  const blink = new THREE.Mesh(new THREE.BoxGeometry(.5, .5, .5), material); blink.position.x = 2; group.add(blink);
  const other = new THREE.Mesh(new THREE.BoxGeometry(.5, .5, .5), material); other.position.x = -2; group.add(other);
  const built = { object: group, animate(time) { blink.visible = time % 14 < 3; }, dispose() {} };
  const saved = mergeElement(built, { settings });
  assert.equal(saved, 1, 'les deux pièces fixes sont fusionnées en une');
  assert.ok(group.children.includes(blink), 'la pièce clignotante reste intacte');
  assert.equal(group.children.length, 2);
  assert.equal(blink.visible, true, 'état initial rétabli');
});

test('une pièce qui bouge seulement sous un enfant reste à part avec ses ancêtres', () => {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial();
  const arm = new THREE.Group(); group.add(arm);
  const part = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material); arm.add(part);
  const fixed = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material); group.add(fixed);
  const built = { object: group, animate(time) { arm.rotation.z = time % 14 < 3 ? .3 : 0; }, dispose() {} };
  mergeElement(built, { settings });
  assert.ok(group.children.includes(arm), 'le bras mobile reste dans le groupe');
  assert.ok(arm.children.includes(part), 'son maillage reste sous le bras');
});
