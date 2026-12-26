import test from 'node:test'; import assert from 'node:assert/strict'; import { devantLesCaches } from '../modele/contre-mur.mjs';
// Une bougie posée à 5 cm derrière un mur (plan z = -6, caméra à l'origine en hauteur 1, visée vers -z) doit revenir devant lui, sans changer d'aspect.
const vue = { rayon: () => [0, 0, -1] };
const mur = { id: 'mur-1', pieces: [{ triangles: [[[-10, -10, -6], [10, -10, -6], [10, 10, -6]], [[-10, -10, -6], [10, 10, -6], [-10, 10, -6]]] }] };
const bougie = z => ({ id: 'bougie-1', volume: { x: 0, y: 1, z, l: .03, h: .12, p: .03 }, pieces: [{ triangles: [[[0, 1, z], [.03, 1, z], [0, 1.12, z]]] }] });
const elements = [{ id: 'mur-1', famille: 'structure', boite: [0, 0, 1000, 1000] }, { id: 'bougie-1', type: 'bougie', boite: [500, 300, 520, 360] }];
const vu = ([x, y, z]) => [x / -z, (y - 1) / -z];
test('une bougie cachée par un mur revient devant lui, aspect inchangé', () => {
  const b = bougie(-6.05), avant = b.pieces[0].triangles[0].map(vu);
  assert.deepEqual(devantLesCaches([mur, b], { elements, vue, W: 1000, H: 1000 }), ['bougie-1']);
  assert.ok(b.volume.z > -6 && b.volume.z < -5.9, `z=${b.volume.z}`);
  b.pieces[0].triangles[0].map(vu).forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(v - avant[i][k]) < 1e-6)));
});
test('une bougie devant le mur ne bouge pas', () => {
  const b = bougie(-5.5); assert.deepEqual(devantLesCaches([mur, b], { elements, vue, W: 1000, H: 1000 }), []); assert.equal(b.volume.z, -5.5);
});
