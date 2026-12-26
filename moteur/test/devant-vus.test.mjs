import test from 'node:test'; import assert from 'node:assert/strict'; import { devantVus } from '../modele/devant-vus.mjs'; import { compresser } from '../inventaire/masques.mjs';
const vue = { pixel: ([x, y, z]) => z < 0 ? [500 + 500 * x / -z, 500 - 500 * y / -z] : null };
const panneau = (z, x0, x1, y0, y1) => [{ couleur: [0, 0, 0], triangles: [[[x0, y0, z], [x1, y0, z], [x1, y1, z]], [[x0, y0, z], [x1, y1, z], [x0, y1, z]]] }];
// Le cadeau occupe les pixels 450 à 550 en largeur, 500 à 560 en hauteur.
const bits = new Uint8Array(100 * 100); for (let y = 50; y < 56; y++) for (let x = 45; x < 55; x++) bits[y * 100 + x] = 1;
const inventaire = { elements: [{ id: 'cadeau-1', type: 'cadeau' }, { id: 'coussin-1', type: 'coussin' }], masques: { 'cadeau-1': compresser(bits, 100, 100) } };
const cadeau = () => ({ id: 'cadeau-1', type: 'cadeau', pieces: panneau(-5, -.5, .5, .4, 1) });
const hautDe = o => Math.max(...o.pieces[0].triangles.flat().map(p => p[1]));

test('un coussin trop haut devant un cadeau vu est abaissé sur sa base', () => {
  const o = [cadeau(), { id: 'coussin-1', type: 'coussin', pieces: panneau(-2, -.3, .3, .2, .92) }], faits = devantVus(o, { inventaire, vue, W: 1000, H: 1000 });
  assert.ok(faits['coussin-1'] < .95); assert.ok(hautDe(o[1]) < .84); assert.equal(Math.min(...o[1].pieces[0].triangles.flat().map(p => p[1])), .2);
});

test('derrière le cadeau, sous lui ou passant devant sur toute la hauteur, rien ne change', () => {
  for (const pieces of [panneau(-8, -1, 1, .2, 1), panneau(-2, -.3, .3, .2, .7), panneau(-2, -.3, .3, -.5, 2)]) {
    const o = [cadeau(), { id: 'coussin-1', type: 'coussin', pieces }]; assert.deepEqual(devantVus(o, { inventaire, vue, W: 1000, H: 1000 }), {});
  }
});
