import test from 'node:test';
import assert from 'node:assert/strict';
import { aDistance } from '../sortie/scene.mjs';

test('une guirlande qui fuit de l’objectif au loin est tenue à une seule distance, les autres ne bougent pas', () => {
  const droite = [[0, 2, -5], [3, 2, -6]]; assert.equal(aDistance(droite, [0, 1.6, 0]), droite);
  const r = aDistance([[0, 1.6, -1], [0, 1.6, -8], [0, 1.6, -40]], [0, 1.6, 0]);
  assert.deepEqual(r.map(p => Math.round(Math.hypot(p[0], p[1] - 1.6, p[2]))), [8, 8, 8]);
});

test('un mur à rondins recule à l’opposé de l’observateur', async () => {
  const { reculer } = await import('../sortie/scene.mjs'), mur = [[0, 0, -4], [3, 0, -4], [3, 2, -4], [0, 2, -4]];
  for (const l of [mur, [...mur].reverse()]) assert.deepEqual([...new Set(reculer(l, [1, 1, 0], .12).map(p => p[2]))], [-4.12]);
});
