import test from 'node:test';
import assert from 'node:assert/strict';

test('un garde-corps dont le haut est caché par une guirlande va de sa lisse haute au plancher', async () => {
  const { hauteurGarde } = await import('../modele/lineaires.mjs');
  // Haut caché (sommet 0.93), plancher vu à 0.53 : la hauteur couvre 0.40, pas l'épaisseur vue (0.27) ramenée au minimum.
  assert.ok(Math.abs(hauteurGarde({ cache: 0.93, sommet: 0.93, bas: 0.53, pose: null, epaisseur: 0.27 }) - 0.40) < 1e-9);
  // Sans haut caché, rien ne change : la pose sur le plancher, sinon l'épaisseur vue, bornée à [0.3, 0.75].
  assert.equal(hauteurGarde({ cache: null, sommet: 0.8, bas: 0.5, pose: 0.5, epaisseur: 0.27 }), 0.5);
  assert.equal(hauteurGarde({ cache: null, sommet: 0.8, bas: 0.5, pose: null, epaisseur: 0.27 }), 0.3);
  assert.equal(hauteurGarde({ cache: null, sommet: 0.8, bas: 0.5, pose: null, epaisseur: 0.9 }), 0.75);
});
