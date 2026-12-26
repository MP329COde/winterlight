import test from 'node:test';
import assert from 'node:assert/strict';

test('sans joint, les lames se touchent et n’ont pas de tranche longue', async () => {
  const { lames } = await import('../modele/lames.mjs'), P = [[0, 0, 0], [1.4, 0, 0], [1.4, 0, -4], [0, 0, -4]], l = lames(P, { vers: [0, -1, 0], sens: [0, 0, 1], jeu: 0 }).flat(), avec = lames(P, { vers: [0, -1, 0], sens: [0, 0, 1] }).flat(); assert.ok(l.length < avec.length);
  const bords = lames(P, { vers: [0, -1, 0], sens: [0, 0, 1], jeu: 0 }).map(q => new Set(q.flat().map(p => Math.round((p[0] - .001) / .14 - .5)))); assert.equal(lames(P, { vers: [0, -1, 0], sens: [0, 0, 1], jeu: 0 }).filter(q => q.length).length, 3); assert.ok(bords.every(b => b.size));
  const face = l.filter(t => t.every(p => Math.abs(p[1] + .012) < 1e-9)), aire = face.reduce((s, [a, b, c]) => s + Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) / 2, 0); assert.ok(Math.abs(aire - 5.6) < 1e-6);
});
