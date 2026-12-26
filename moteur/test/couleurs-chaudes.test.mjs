import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eclairer } from '../sortie/lumiere.mjs';
import { teinteBois } from '../sortie/scene.mjs';

const photo = rvb => ({ width: 40, height: 30, data: Uint8Array.from({ length: 40 * 30 * 3 }, (_, i) => rvb[i % 3]) });
const saturation = (lieu, rvb) => eclairer({ objets: [], inventaire: { elements: [], masques: {} }, photo: photo(rvb), metre: 2.1, lieu }).reglages.saturation;

test('une pièce chaude ne compte pas deux fois la teinte des lampes : la saturation baisse, au plus d’un cinquième', () => {
  assert.equal(saturation('dedans', [200, 120, 60]), .8);
  const tiede = saturation('dedans', [140, 120, 110]); assert.ok(tiede < 1 && tiede > .8, String(tiede));
});
test('une pièce neutre ou froide et une scène dehors gardent leurs couleurs', () => {
  assert.equal(saturation('dedans', [120, 120, 120]), 1);
  assert.equal(saturation('dedans', [90, 110, 150]), 1);
  assert.equal(saturation('dehors', [200, 120, 60]), 1);
});
test('dedans, un bois garde sa teinte médiane ; dehors, elle est relevée de sa part éclairée', () => {
  assert.deepEqual(teinteBois([100, 60, 40], [200, 120, 60], false), [100, 60, 40]);
  assert.deepEqual(teinteBois([100, 60, 40], [200, 120, 60], true), [150, 90, 50]);
});
