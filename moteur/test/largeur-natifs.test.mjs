// Un conifère natif se rend plus étroit que sa largeur voulue : la largeur de sortie est corrigée d'un facteur fixe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conifere, LARGEUR_RENDUE } from '../sortie/natifs.mjs';

test('conifère étroit : largeur = plancher de 0,75 × facteur de rendu', () => {
  // h = 3 m, l = 0,6 m : r = 0,2, la largeur est au plancher quel que soit le modèle.
  for (const graine of [0, 1, 2, 3, 4, 5]) {
    const c = conifere({ l: 0.6, h: 3, graine });
    assert.equal(c.scale[0], Math.round(0.75 * LARGEUR_RENDUE * 1000) / 1000);
    assert.equal(c.scale[0], c.scale[2]);
  }
});
