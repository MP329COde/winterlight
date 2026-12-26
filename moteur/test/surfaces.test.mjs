import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collines, lointains } from '../modele/collines.mjs';
import { lames, traversees } from '../modele/lames.mjs';
import { nervures } from '../modele/nervures.mjs';
import { viseur } from '../modele/nuage.mjs';

const bornes = (t, k) => { const l = t.flat(2 - 1).map(p => p[k]); return [Math.min(...l), Math.max(...l)]; };
test('les lames couvrent un mur, restent dans son contour et évitent ses ouvertures', () => {
  const mur = [[0, 0, -5], [4, 0, -5], [4, 2, -5], [2, 3, -5], [0, 2, -5]], trou = [[1, .5, -5], [2, .5, -5], [2, 1.5, -5], [1, 1.5, -5]], p = lames(mur, { trous: [trou] }), t = p.flat();
  assert.equal(p.length, 3); assert.ok(p.every(q => q.length)); assert.equal(t.length % 10, 0);
  const [x, y, z] = [0, 1, 2].map(k => bornes(t, k)); assert.ok(x[0] >= -1e-6 && x[1] <= 4 + 1e-6 && y[0] >= -1e-6 && y[1] <= 3 + 1e-6, JSON.stringify([x, y])); assert.ok(z[0] >= -5 - 1e-6 && z[1] > -5 && z[1] < -4.98, 'du côté de la caméra');
  for (const [a, b, c] of t) { const g = [0, 1].map(k => (a[k] + b[k] + c[k]) / 3); assert.ok(!(g[0] > 1.15 && g[0] < 1.85 && g[1] > .6 && g[1] < 1.4), 'rien dans la fenêtre'); }
  assert.deepEqual(traversees([[0, 0], [2, 0], [2, 1], [0, 1]], 1), [[0, 1]]);
});
test('un plancher reçoit ses lames sur le dessus, dans le sens de la longueur', () => {
  const t = lames([[0, 0, 0], [6, 0, 0], [6, 0, -2], [0, 0, -2]], { vers: [0, 1e3, 0], sens: 'long' }).flat(); assert.ok(bornes(t, 1)[1] > .01 && bornes(t, 1)[0] >= -1e-9); assert.ok(t.some(q => Math.max(...q.map(p => p[0])) - Math.min(...q.map(p => p[0])) > 5.9));
});
test('nervures : baguettes dans le sens de la pente, rien sur un toit plat', () => {
  const t = nervures([[0, 0, 0], [4, 0, 0], [4, 2, -2], [0, 2, -2]]); assert.ok(t.length > 60 && t.length % 12 === 0); assert.deepEqual(nervures([[0, 1, 0], [4, 1, 0], [4, 1, -2], [0, 1, -2]]), []);
});
test('collines : crête lue sous le ciel, normales unitaires tournées vers le haut', () => {
  const { triangles, normales } = collines(Array.from({ length: 6 }, (_, i) => [i * 8 - 20, 2 + i % 3, -40])); assert.equal(triangles.length, 40); assert.equal(normales.length, 40); for (const n of normales.flat()) assert.ok(n[1] >= 0 && Math.abs(Math.hypot(...n) - 1) < 1e-6);
  const W = 200, H = 120, vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, W, H), ciel = new Uint8Array(W * H), proche = new Uint8Array(W * H); for (let v = 0; v < 54; v++) for (let u = 0; u < W; u++) ciel[v * W + u] = 1;
  const l = lointains({ vue, ciel, proche, W, H, distance: 60 }); assert.ok(l.crete.length > 60 && l.crete.every(p => p[1] > 1)); assert.equal(lointains({ vue, ciel, proche: proche.fill(1), W, H, distance: 60 }), null, 'des arbres devant : aucune colline inventée');
});
