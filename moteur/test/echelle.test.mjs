import test from 'node:test'; import assert from 'node:assert/strict'; import { echelleCentrale } from '../modele/construire.mjs';
test('un repère en plus ou en moins déplace peu l’échelle, un repère absurde ne compte pas', () => {
  const l = [[1.9, 8], [1.7, 7], [2.3, 3], [2.3, 3], [2.4, 3], [2.4, 3], [2.2, 3]].map(([m, poids]) => ({ m, poids })), a = echelleCentrale(l), b = echelleCentrale([...l, { m: 2.03, poids: 6 }]); assert.ok(Math.abs(a / b - 1) < .04, `${a} ${b}`);
  assert.ok(Math.abs(echelleCentrale([...l, { m: 9, poids: 3 }]) / a - 1) < .06); assert.ok(Math.abs(echelleCentrale([{ m: 2, poids: 1 }]) - 2) < 1e-9); assert.ok(Number.isNaN(echelleCentrale([])));
});
