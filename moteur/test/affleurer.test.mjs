import test from 'node:test'; import assert from 'node:assert/strict';
import { affleurer, enfoui, suivre, rapprocher } from '../modele/affleurer.mjs';

// Caméra droite : le pixel (u, v) regarde vers (u, -v, -100).
const vue = { rayon: (u, v) => [u / 100, -v / 100, -1] }, plat = () => 0;

test('un rocher posé sur la neige ne bouge pas', () => {
  const v = { x: 0, y: 0, z: -10, l: .5, h: .3, p: .5 };
  assert.equal(enfoui(v, plat), false); assert.equal(affleurer({ vue, v, boite: [-2, 8, 2, 10], sol: plat }), null);
});

test('un rocher sous la neige est reposé sur le rayon de son pied, à la même taille sur l’image', () => {
  const v = { x: 0, y: -.5, z: -10, l: .5, h: .2, p: .5 }, r = affleurer({ vue, v, boite: [-2, 8, 2, 10], sol: plat });
  assert.ok(r && Math.abs(r.volume.z + 10) < .1); assert.ok(r.volume.y > -.05);
  const butte = (x, y) => y > 5 ? 1 : 0, c = affleurer({ vue, v: { ...v, y: 0, h: .5 }, boite: [-2, 6, 2, 10], sol: butte });
  assert.ok(c.volume.z > -7); assert.ok(Math.abs(c.volume.h - .5 * c.k) < 1e-9);
});

test('les triangles suivent le volume', () => {
  assert.deepEqual(suivre([[[1, 1, 1], [2, 1, 1], [1, 2, 1]]], { x: 1, y: 1, z: 1 }, { x: 0, y: 0, z: 0 }, 2)[0][1], [2, 0, 0]);
});

test('une applique rapprochée garde sa place sur l’image', () => {
  const v = rapprocher({ x: 2, y: 3, z: -10, l: 1, h: 1, p: 1 }, .5);
  assert.deepEqual([v.x, v.y, v.z, v.h], [1, 2, -5, .5]);
});
