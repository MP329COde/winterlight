import test from 'node:test';
import assert from 'node:assert/strict';
import { compresser } from '../inventaire/masques.mjs';
import { passages } from '../modele/interieur.mjs';

// Un mur plan z = -4, percé d'un trou de pixels [80, 120) x [20, 60) sur une image de 200 x 100 ; rien d'autre.
const W = 200, H = 100, vue = { rayon: (u, v) => [u / W - .5, .5 - v / H, -1] };
const masque = fn => { const bits = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) bits[y * W + x] = fn(x, y) ? 1 : 0; return compresser(bits, W, H); };
const mur = masque((x, y) => !(x >= 80 && x < 120 && y >= 20 && y < 60));
const dans = masque((x, y) => x >= 80 && x < 120 && y >= 20 && y < 60);
const pts = z => Array.from({ length: 8 }, (_, i) => [i * .1 - .35, .5, z]);
function scene(z) {
  const cuisine = { id: 'frigo', type: 'réfrigérateur', boite: [400, 200, 600, 600] }, murA = { id: 'mur-test', type: 'mur', boite: [0, 0, 1000, 1000] };
  return { m: { id: 'mur-test', axe: 2, valeur: -4, faces: [{ e: murA }] }, inventaire: { masques: { 'mur-test': mur, frigo: dans }, elements: [murA, cuisine] }, nuage: { points: id => (id === 'frigo' ? pts(z) : []) } };
}

test('un trou de mur rempli par des objets situés derrière lui est percé', () => {
  const { m, inventaire, nuage } = scene(-6), trous = passages(m, { inventaire, nuage, vue, W, H });
  assert.equal(trous.length, 1); const [t] = trous, pres = (x, y) => Math.abs(x - y) < .02;
  // Le trou occupe [80, 120) x [20, 60) pixels : sur le mur z = -4, à 4 de la caméra, c'est x ∈ [-0.4, 0.4] et y ∈ [0.6, 2.2].
  assert.ok(pres(t.a, -.4) && pres(t.b, .4) && pres(t.bas, .6) && pres(t.haut, 2.2), JSON.stringify(t));
});

test('un trou rempli par des objets devant le mur n’est pas une baie', () => {
  const { m, inventaire, nuage } = scene(-2);
  assert.deepEqual(passages(m, { inventaire, nuage, vue, W, H }), []);
});
