import test from 'node:test';
import assert from 'node:assert/strict';
import { fermerCoins } from '../modele/coins.mjs';
const face = { axe: 2, valeur: -10, contour: [[-4, 0], [-1, 0], [-1, 3], [-4, 3]] }, cote = { axe: 0, valeur: 0, contour: [[-18, 0], [-10.2, 0], [-10.2, 5], [-18, 5]] };
test('la façade rejoint le mur de côté quand la photo y montre du mur', () => {
  const [r] = fermerCoins([face, cote], () => true, 1); assert.equal(r.i, 0); assert.deepEqual(r.contour, [[-4, 0], [0, 0], [0, 3], [-4, 3]]);
});
test('un vrai passage, un mur trop loin ou d’un autre corps restent ouverts', () => {
  assert.equal(fermerCoins([face, cote], p => p[0] < -.8, 1).length, 0); assert.equal(fermerCoins([face, { ...cote, valeur: 2.5 }], () => true, 1).length, 0);
  assert.equal(fermerCoins([face, { ...cote, contour: [[-18, 0], [-13, 0], [-13, 5]] }], () => true, 1).length, 0); assert.equal(fermerCoins([{ ...face, pignon: true }, cote], () => true, 1).length, 0);
  assert.equal(fermerCoins([{ ...face, contour: [[-4, 0], [-1, 0], [-2, 3], [-4, 3]] }, cote], () => true, 1).length, 0, 'bout en pointe');
});
