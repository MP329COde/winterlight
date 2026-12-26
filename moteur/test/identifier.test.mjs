import test from 'node:test';
import assert from 'node:assert/strict';
import { aplatir, identifier, rendre } from '../rendu/triangles.mjs';

test('la silhouette rapide donne exactement les pixels du rendu complet', () => {
  let g = 7; const h = () => (g = g * 16807 % 2147483647) / 2147483647, camera = { champ: 55, inclinaison: 4, roulis: 1, cap: 20 }, lots = [], tris = [];
  for (let id = 0; id < 12; id++) { const l = Array.from({ length: 40 }, () => { const o = [h() * 8 - 4, h() * 4 - 2, h() * 9 - 8]; return [0, 1, 2].map(() => o.map(v => v + h() * 2 - 1)); }); l.push([[0, 0, -3], [0, 0, -3], [1, 1, -3]]); lots.push({ c: aplatir(l), id }); tris.push(...l.map(p => ({ p, couleur: [9, 9, 9], id }))); }
  const a = identifier(lots, camera, 200, 120), b = rendre(tris, camera, 200, 120).ids; assert.ok(b.some(v => v >= 0)); assert.deepEqual(a, b);
});
