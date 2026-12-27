import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parLOeil } from '../modele/exterieur.mjs';

test('une façade qui passe par l’œil n’est pas bâtie', () => {
  assert.equal(parLOeil({ valeur: -.05 }), true);
  assert.equal(parLOeil({ valeur: .009 }), true);
  assert.equal(parLOeil({ valeur: -.8 }), false);
});
