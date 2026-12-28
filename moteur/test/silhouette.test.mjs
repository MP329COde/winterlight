import test from 'node:test';
import assert from 'node:assert/strict';
import { rectangles, silhouette } from '../modele/silhouette.mjs';
import { compresser } from '../inventaire/masques.mjs';

const carre = compresser(Uint8Array.from({ length: 400 }, (_, i) => +(i % 20 >= 4 && i % 20 < 16 && i >= 80 && i < 320)), 20, 20);

test('un masque plein donne un rectangle ; en cadre, son milieu reste vide', () => {
  assert.deepEqual(rectangles(carre, 2), [[2, 2, 8, 8]]);
  const cases = rectangles(carre, 2, 1).reduce((s, [x0, y0, x1, y1]) => s + (x1 - x0) * (y1 - y0), 0);
  assert.equal(cases, 20);
});

test('la silhouette se tient à la profondeur demandée, face à la caméra', () => {
  const vue = { rayon: (u, v) => [(u - 10) / 20, (10 - v) / 20, -1] }, t = silhouette(carre, { vue, W: 20, H: 20, D: 4, epaisseur: .5, pas: 2 });
  assert.equal(t.length, 12);
  const z = t.flat().map(p => p[2]);
  assert.ok(Math.abs(Math.max(...z) + 4) < 1e-6 && Math.abs(Math.min(...z) + 4.5) < 1e-6);
});
