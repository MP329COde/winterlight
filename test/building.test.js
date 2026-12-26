import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildRailing, buildRoof, buildSlab, buildStairs, buildWall, prismGeometry } from '../src/props-building.js';
import { ELEMENT_TYPES, createSceneData, serializeSceneData, validateSceneData } from '../src/scene-data.js';

const builders = { wall: buildWall, roof: buildRoof, slab: buildSlab, stairs: buildStairs, railing: buildRailing };
const box = built => new THREE.Box3().setFromObject(built.object);

// Volume signé : positif seulement si toutes les faces sont orientées vers l'extérieur.
function volume(geometry) {
  const at = geometry.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let total = 0;
  for (let i = 0; i < at.count; i += 3) {
    a.fromBufferAttribute(at, i); b.fromBufferAttribute(at, i + 1); c.fromBufferAttribute(at, i + 2);
    total += a.dot(b.cross(c)) / 6;
  }
  return total;
}

test('bâti : un prisme est fermé et orienté vers l’extérieur, quel que soit le sens du contour', () => {
  const square = [[0, 0, 0], [2, 0, 0], [2, 3, 0], [0, 3, 0]];
  for (const points of [square, [...square].reverse()]) assert.ok(Math.abs(volume(prismGeometry(points, .2)) - 1.2) < 1e-6);
  const concave = [[0, 0, 0], [4, 0, 0], [4, 1, 0], [1, 1, 0], [1, 3, 0], [0, 3, 0]];
  assert.ok(Math.abs(volume(prismGeometry(concave, 1)) - 6) < 1e-6);
});

test('bâti : un contour dégénéré ne construit rien', () => {
  assert.equal(prismGeometry([[0, 0, 0], [1, 0, 0]], .1), null);
  assert.equal(prismGeometry([[0, 0, 0], [1, 0, 0], [2, 0, 0]], .1), null);
  assert.equal(buildStairs({ params: { ...ELEMENT_TYPES.stairs.defaults, points: [] } }).object.children.length, 0);
});

test('bâti : dalle et toit s’épaississent vers le bas, la neige reste dans le contour', () => {
  const params = { ...ELEMENT_TYPES.slab.defaults, snow: .2 };
  for (const points of [params.points, [...params.points].reverse()]) {
    const bounds = box(buildSlab({ params: { ...params, points } }));
    assert.ok(Math.abs(bounds.min.y - (.3 - params.thickness)) < 1e-6);
    assert.ok(Math.abs(bounds.max.y - .5) < 1e-6);
    assert.ok(bounds.max.x <= 2 + 1e-6 && bounds.min.x >= -2 - 1e-6);
  }
});

test('bâti : l’escalier va du point bas au point haut, le garde-corps suit son tracé', () => {
  const stairs = box(buildStairs({ params: { ...ELEMENT_TYPES.stairs.defaults, snow: 0 } }));
  assert.ok(Math.abs(stairs.max.y - .9) < 1e-6);
  assert.ok(Math.abs(stairs.min.z + .5) < 1e-6 && Math.abs(stairs.max.z - 1) < 1e-6);
  const rail = box(buildRailing({ params: { ...ELEMENT_TYPES.railing.defaults, points: [[0, 0, 0], [0, 0, 3]] } }));
  assert.ok(rail.max.z > 2.9 && rail.max.x < .1);
});

test('bâti : chaque élément se retire seul et la scène reste valide', () => {
  const scene = createSceneData({ id: 'essai-bati' });
  scene.elements = Object.keys(builders).map((type, i) => ({ id: `${type}-1`, type, position: [i, 0, 0], params: {} }));
  scene.elements.push({ id: 'fenetre-1', type: 'window', position: [0, 1, .02], params: {} });
  const saved = validateSceneData(JSON.parse(serializeSceneData(scene)));
  assert.equal(saved.elements.length, 6);
  const without = validateSceneData({ ...saved, elements: saved.elements.filter(e => e.id !== 'fenetre-1') });
  assert.deepEqual(without.elements.find(e => e.id === 'wall-1'), saved.elements.find(e => e.id === 'wall-1'));
  for (const element of without.elements) assert.ok(!box(builders[element.type](element)).isEmpty(), element.type);
});

test('bâti : un mur percé perd la matière de l’ouverture et se referme à la demande', () => {
  const points = [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0]], hole = [[1, 1, 0], [2, 1, 0], [2, 2, 0], [1, 2, 0]];
  for (const loop of [hole, [...hole].reverse()]) assert.ok(Math.abs(volume(prismGeometry(points, .5, { holes: [loop] })) - 5.5) < 1e-6);
  const triangles = openings => buildWall({ params: { ...ELEMENT_TYPES.wall.defaults, points, holes: [hole], openings } }).object.children[0].geometry.attributes.position.count;
  assert.ok(triangles(true) > triangles(false));
  const scene = createSceneData({ id: 'essai-mur' });
  scene.elements = [{ id: 'mur-1', type: 'wall', position: [0, 0, 0], params: { holes: [hole] } }];
  assert.deepEqual(validateSceneData(scene).elements[0].params.holes, [hole]);
});
