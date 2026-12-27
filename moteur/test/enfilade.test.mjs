import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enfilade } from '../modele/exterieur.mjs';

test('un mur de côté droit devant l’appareil est une fausse lecture', () => {
  assert.equal(enfilade([[.01, 0, -1], [-.02, .1, -1], [.03, 0, -1]]), true);
});

test('un mur de côté vu de biais reste', () => {
  assert.equal(enfilade([[.2, 0, -1], [.35, .1, -1], [.02, 0, -1]]), false);
  assert.equal(enfilade([]), false);
});
