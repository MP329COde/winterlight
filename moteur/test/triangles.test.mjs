// Tests du rendu de triangles : position, profondeur, croisement, plan proche, caméra tournée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rendre } from '../rendu/triangles.mjs';
import { projeter } from '../mesures/camera.mjs';

const W = 1344, H = 756;
const face = { champ: 60, inclinaison: 0, roulis: 0, cap: 0 };
const tri = (p, id, couleur = [200, 100, 50]) => ({ p, id, couleur });
const pix = (r, x, y) => r.ids[y * W + x];

test('triangle face caméra au bon pixel', () => {
  const r = rendre([tri([[-1, -1, -10], [1, -1, -10], [0, 1, -10]], 5)], face, W, H);
  assert.equal(pix(r, 672, 378), 5);
  // Bord droit à y = 0 : x = 0,5 à z = -10, soit u = 672 + 654,8 * 0,5 / 10 = 704,7.
  assert.equal(pix(r, 704, 378), 5);
  assert.equal(pix(r, 706, 378), -1);
  assert.equal(pix(r, 672, 200), -1);
  assert.ok(Math.abs(r.profondeur[378 * W + 672] - 10) < 1e-3);
});

test('le plus proche cache le plus loin, quel que soit l ordre', () => {
  const loin = tri([[-3, -3, -20], [3, -3, -20], [0, 3, -20]], 1, [255, 0, 0]);
  const pres = tri([[-1, -1, -10], [1, -1, -10], [0, 1, -10]], 2, [0, 0, 255]);
  for (const liste of [[loin, pres], [pres, loin]]) {
    const r = rendre(liste, face, W, H);
    assert.equal(pix(r, 672, 378), 2);
    assert.ok(Math.abs(r.profondeur[378 * W + 672] - 10) < 1e-3);
  }
});

test('deux triangles qui se croisent donnent les deux ids', () => {
  const a = tri([[-2, -2, -10], [2, -2, -10], [0, 2, -10]], 1);
  const b = tri([[-1, -1, -7], [1, -1, -13], [0, 1, -10]], 2);
  const r = rendre([a, b], face, W, H);
  const ensemble = new Set(r.ids);
  assert.ok(ensemble.has(1) && ensemble.has(2));
});

test('triangle qui passe derrière la caméra : pas d erreur, pas de pixel aberrant', () => {
  const t = tri([[-1, -1, -10], [1, -1, -10], [0, -1, 5]], 3);
  const r = rendre([t], face, W, H);
  const tous = [...r.profondeur].filter(d => d !== Infinity);
  assert.ok(tous.length > 0);
  assert.ok(tous.every(d => Number.isFinite(d) && d >= 0.01));
});

test('triangle entièrement derrière la caméra : rien', () => {
  const r = rendre([tri([[-1, -1, 5], [1, -1, 5], [0, 1, 5]], 4)], face, W, H);
  assert.ok(r.ids.every(id => id === -1));
  assert.ok(r.profondeur.every(d => d === Infinity));
});

test('caméra tournée (cap 30, inclinaison 5) : le centroïde tombe où projeter le prévoit', () => {
  const cam = { champ: 50, inclinaison: 5, roulis: 0, cap: 30 };
  const P = [1, 0.5, -8], d = 0.3;
  const t = tri([[P[0] - d, P[1] - d, P[2]], [P[0] + d, P[1] - d, P[2]], [P[0] - d, P[1] + d, P[2]]], 7);
  const r = rendre([t], cam, W, H);
  let sx = 0, sy = 0, n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (pix(r, x, y) === 7) { sx += x + 0.5; sy += y + 0.5; n++; }
  assert.ok(n > 50);
  const [u, v] = projeter(cam, [P[0] - d / 3, P[1] - d / 3, P[2]], W, H);
  assert.ok(Math.abs(sx / n - u) < 1.5, `u ${sx / n} attendu ${u}`);
  assert.ok(Math.abs(sy / n - v) < 1.5, `v ${sy / n} attendu ${v}`);
});
