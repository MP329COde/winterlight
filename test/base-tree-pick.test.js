import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { addHidden, baseTreeKey, cleanHiddenEntry, coniferElementFromInstance, hiddenKeys, removeHidden } from '../src/base-trees.js';
import { ELEMENT_TYPES, SceneDataError, serializeSceneData, validateSceneData } from '../src/scene-data.js';

// Matrice d'instance telle que la forêt la construit : rotation autour de Y, mise à l'échelle, position.
function instanceMatrix({ x, y, z, yawDeg, height, breadth = 1 }) {
  const yaw = THREE.MathUtils.degToRad(yawDeg);
  return new THREE.Matrix4().makeRotationY(yaw)
    .scale(new THREE.Vector3(height * breadth, height, height * .9))
    .setPosition(x, y, z).toArray();
}

const spruce = { species: 'conifer:nordmann', stand: 0, index: 12 };

test('une instance de sapin de base devient un conifère à sa position, hauteur et orientation', () => {
  const matrix = instanceMatrix({ x: 1.25, y: -.1, z: -3.5, yawDeg: 40, height: 2.6, breadth: 1.1 });
  const element = coniferElementFromInstance(matrix, { id: 'conifere-1', model: 'nordmann' });
  assert.equal(element.type, 'conifer');
  assert.equal(element.id, 'conifere-1');
  assert.deepEqual(element.position, [1.25, -.1, -3.5]);
  assert.equal(element.rotation[0], 0);
  assert.ok(Math.abs(element.rotation[1] - 40) < .01, `lacet ${element.rotation[1]}`);
  assert.deepEqual(element.scale, [1, 1, 1]);
  assert.deepEqual(element.params, { model: 'nordmann', height: 2.6 });
});

test('un élément converti est valide pour le format de scène', () => {
  const matrix = instanceMatrix({ x: 0, y: 0, z: 0, yawDeg: 0, height: 3 });
  const element = coniferElementFromInstance(matrix, { id: 'conifere-1', model: 'nordmann' });
  const data = validateSceneData({ format: 1, id: 'forest', base: 'forest', elements: [element] });
  assert.equal(data.elements[0].type, 'conifer');
  assert.equal(data.elements[0].params.height, 3);
});

test('la hauteur convertie est bornée comme le paramètre de l’élément', () => {
  const tall = instanceMatrix({ x: 0, y: 0, z: 0, yawDeg: 0, height: 30 });
  assert.equal(coniferElementFromInstance(tall, { id: 'a', model: 'nordmann' }).params.height, 8);
  assert.ok(ELEMENT_TYPES.conifer.params.height.min <= 3.6 && ELEMENT_TYPES.conifer.params.height.max >= 3.6);
});

test('la clé d’une instance est stable et distingue espèce, étage et rang', () => {
  assert.equal(baseTreeKey(spruce), 'conifer:nordmann/0/12');
  assert.notEqual(baseTreeKey(spruce), baseTreeKey({ ...spruce, stand: 1 }));
  assert.notEqual(baseTreeKey(spruce), baseTreeKey({ ...spruce, index: 13 }));
});

test('ajouter une instance masquée ne crée pas de doublon, la retirer la rétablit', () => {
  let list = addHidden([], spruce);
  list = addHidden(list, { ...spruce });
  assert.equal(list.length, 1);
  assert.ok(hiddenKeys(list).has('conifer:nordmann/0/12'));
  list = removeHidden(list, spruce);
  assert.deepEqual(list, []);
});

test('les entrées invalides sont refusées (espèce, étage, rang)', () => {
  assert.equal(cleanHiddenEntry({ species: 'nordmann', stand: 0, index: 1 }), null);
  assert.equal(cleanHiddenEntry({ species: 'conifer:nordmann', stand: 10, index: 1 }), null);
  assert.equal(cleanHiddenEntry({ species: 'conifer:nordmann', stand: 0, index: -1 }), null);
  assert.equal(cleanHiddenEntry({ species: 'conifer:nordmann', stand: 0, index: 1.5 }), null);
  assert.deepEqual(cleanHiddenEntry(spruce), spruce);
});

test('hiddenBase : sérialisé, relu, sans doublon', () => {
  const data = validateSceneData({ format: 1, id: 'forest', base: 'forest', hiddenBase: [spruce, { ...spruce }, { species: 'conifer:fuseau-sombre', stand: 1, index: 4 }] });
  assert.equal(data.hiddenBase.length, 2);
  const text = serializeSceneData(data);
  const again = validateSceneData(JSON.parse(text));
  assert.deepEqual(again.hiddenBase, data.hiddenBase);
  assert.match(text, /"hiddenBase"/);
});

test('hiddenBase : une liste absente reste vide, une valeur invalide est signalée', () => {
  const plain = validateSceneData({ format: 1, id: 'forest', base: 'forest' });
  assert.deepEqual(plain.hiddenBase, []);
  assert.doesNotMatch(serializeSceneData(plain), /hiddenBase/);
  assert.throws(() => validateSceneData({ format: 1, id: 'forest', base: 'forest', hiddenBase: [{ species: 'x', stand: 0, index: 0 }] }), SceneDataError);
  assert.throws(() => validateSceneData({ format: 1, id: 'forest', base: 'forest', hiddenBase: 'nordmann' }), SceneDataError);
});
