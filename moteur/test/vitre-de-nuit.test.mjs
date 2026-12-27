import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vitreDeNuit } from '../modele/exterieur.mjs';
import { compresser } from '../inventaire/masques.mjs';

const W = 40, H = 40, masque = compresser(new Uint8Array(W * H).fill(1), W, H);
const photo = couleur => { const data = new Uint8Array(W * H * 3).fill(255); for (let i = 0; i < W * H; i++) data.set(couleur(i % W), 3 * i); return { width: W, height: H, data }; };

test('une vitre bleue aux cadres de bois montre la nuit, une vitre chaude est allumée', () => {
  assert.equal(vitreDeNuit(photo(x => x < 12 ? [120, 80, 45] : [110, 120, 150]), masque), true);
  assert.equal(vitreDeNuit(photo(x => x < 12 ? [210, 150, 80] : [110, 120, 150]), masque), false);
  assert.equal(vitreDeNuit(photo(() => [90, 60, 40]), masque), false);
});
