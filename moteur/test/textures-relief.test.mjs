import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relief } from '../textures/relief.mjs';
// Un panneau de 1 m sur 1 m, face vers +z.
const panneau = [[[0, 0, 0], [1, 0, 0], [1, 1, 0]], [[0, 0, 0], [1, 1, 0], [0, 1, 0]]];
const aire = t => { const a = t[1].map((x, i) => x - t[0][i]), b = t[2].map((x, i) => x - t[0][i]); return Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) / 2; };
const bois = { matiere: 'bois', sens: 'vertical', pas_m: .2, joint_m: .02, amplitude_m: .01 };

test('creuse un joint tous les pas, à la profondeur demandée, sans percer la surface', () => {
  const r = relief({ triangles: panneau, matiere: bois });
  const z = r.triangles.flat().map(p => p[2]);
  assert.ok(Math.abs(Math.min(...z) + .01) < 1e-9 && Math.abs(Math.max(...z)) < 1e-9);
  const fonds = new Set(r.triangles.flat().filter(p => p[2] < -.0099).map(p => p[0].toFixed(2)));
  assert.deepEqual([...fonds].sort(), ['0.00', '0.20', '0.40', '0.60', '0.80', '1.00']);
  // vue de face, la surface est entièrement couverte
  const face = r.triangles.reduce((s, t) => s + aire(t.map(p => [p[0], p[1], 0])), 0);
  assert.ok(Math.abs(face - 1) < 1e-6, `${face}`);
  assert.equal(r.normales.length, r.triangles.length);
  assert.ok(r.normales.every(n => n[0][2] > 0), 'toutes les faces restent tournées vers l’extérieur');
});
test('lames horizontales : les joints suivent la hauteur', () => {
  const r = relief({ triangles: panneau, matiere: { ...bois, sens: 'horizontal' } });
  assert.equal(new Set(r.triangles.flat().filter(p => p[2] < -.0099).map(p => p[1].toFixed(2))).size, 6);
});
test('matière sans relief ou plafond dépassé : surface intacte, avec la raison', () => {
  for (const r of [relief({ triangles: panneau, matiere: 'verre' }), relief({ triangles: panneau, matiere: bois, plafond: 10 })]) {
    assert.ok(r.raison); assert.equal(r.triangles.length, 2);
  }
});
