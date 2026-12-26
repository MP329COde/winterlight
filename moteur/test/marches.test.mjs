import test from 'node:test';
import assert from 'node:assert/strict';
import { sansRampes } from '../inventaire/marches.mjs';
import { cadre, compresser } from '../inventaire/masques.mjs';
import { graineDuLieu } from '../modele/fabriques/hasard.mjs';

const M = (...r) => { const b = new Uint8Array(40000); for (const [x0, x1, y0, y1] of r) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) b[y * 200 + x] = 1; return compresser(b, 200, 200); };
test('un escalier vu avec sa rampe s’arrête au plancher, et garde la tête de sa rampe à part', () => {
  const e = { type: 'escalier', masque: M([60, 100, 60, 120]) }, rampe = { type: 'garde-corps', masque: M([62, 99, 62, 118]) }, voisin = { type: 'garde-corps', masque: M([101, 160, 60, 85]) };
  sansRampes([e, rampe, voisin]); assert.equal(cadre(e.masque)[1], 84); assert.equal(e.avec_rampes.cadre[1], 60); assert.ok(Math.abs(e.avec_rampes.tete - 80) < 2);
});
test('sans rampe ou sans garde-corps voisin, l’escalier garde son masque', () => {
  const m = M([60, 100, 60, 120]), e = { type: 'escalier', masque: m }; sansRampes([e, { type: 'garde-corps', masque: M([101, 160, 60, 85]) }]); assert.equal(e.masque, m);
  sansRampes([e, { type: 'garde-corps', masque: M([62, 99, 62, 118]) }]); assert.equal(e.masque, m);
});
test('la graine d’une forme dépend de sa place, pas de son rang', () => {
  assert.equal(graineDuLieu('rocher', [100, 200, 140, 260]), graineDuLieu('rocher', [101, 201, 141, 261])); assert.notEqual(graineDuLieu('rocher', [100, 200, 140, 260]), graineDuLieu('rocher', [400, 200, 440, 260]));
});
