// Une guirlande coupée en morceaux (un pan caché par une porte) garde chaque morceau de quelque taille qu'il soit, s'il est assez gros pour être un fil.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fils } from '../modele/fil.mjs';

test('un morceau de 10 % de la guirlande reste un fil à part', () => {
  const w = 200, h = 60, plages = [];
  for (let y = 20; y < 24; y++) { plages.push(y * w + 10, 140); plages.push(y * w + 160, 16); }
  const masque = { w, h, plages };
  const f = fils(masque, { autres: [] });
  assert.equal(f.length, 2);
});
