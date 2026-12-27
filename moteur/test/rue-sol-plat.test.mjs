import { test } from 'node:test';
import assert from 'node:assert/strict';
import { butteHabitee } from '../modele/neige.mjs';

const contour = [[-6, 5], [6, 5], [6, 30], [-6, 30]];

test('des gens debout entre les murs : la rue reste plate, sans butte', () => {
  assert.equal(butteHabitee(contour, [{ x: 0, z: -16 }, { x: -4, z: -18 }]), true);
});

test('une maison perchée garde sa butte : au plus un élément posé sous elle', () => {
  assert.equal(butteHabitee(contour, [{ x: 0, z: -16 }, { x: 0, z: -2 }]), false);
  assert.equal(butteHabitee(contour, []), false);
});
