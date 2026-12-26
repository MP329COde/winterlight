import test from 'node:test';
import assert from 'node:assert/strict';
import { DIMENSIONS, essence, meuble } from '../sortie/natifs.mjs';
import { blancs } from '../sortie/lumiere.mjs';
test('un meuble natif prend exactement la taille mesurée', () => {
  const d = { l: 2.48, h: .85, p: .95, couleur: [150, 140, 135] }, m = meuble('canapé', d), D = DIMENSIONS[m.params.item]; assert.equal(m.params.item, 'sofa3');
  [d.l, d.h, d.p].forEach((v, k) => assert.ok(Math.abs(D[k] * m.scale[k] - v) < .005));
});
test('un meuble trop déformé garde sa forme mesurée', () => { assert.equal(meuble('chaise', { l: 2, h: .3, p: .4, couleur: [90, 60, 40] }), null); assert.equal(meuble('rocher', { l: 1, h: 1, p: 1, couleur: [1, 1, 1] }), null); });
test('l’essence suit la teinte', () => { assert.equal(essence([45, 35, 30]), 'dark'); assert.equal(essence([230, 225, 215]), 'white'); });
test('la neige sert de blanc dehors, rien ne change dedans', () => {
  const inv = { elements: [{ type: 'neige au sol', couleur: '#8f9dbe', aire: 20 }] }, b = blancs(inv, 'dehors'), n = b([143, 157, 190]); assert.ok(Math.max(...n) - Math.min(...n) < 12 && n[0] > 215, n.join()); assert.deepEqual(blancs(inv, 'dedans')([10, 20, 30]), [10, 20, 30]);
});
