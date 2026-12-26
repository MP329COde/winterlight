import test from 'node:test';
import assert from 'node:assert/strict';
import { conifere, GIVRES, CONIFERES } from '../sortie/natifs.mjs';
// La neige d'un conifère n'a pas de quantité réglable : l'application ne sait que le choisir ou non (famille de modèles givrés).
// Le choix suit donc la part de pixels blancs de son propre masque, arbre par arbre, et ne dépend pas de la photo voisine.
test('un conifère vu enneigé prend toujours un modèle givré, un conifère vu vert jamais', () => {
  for (let graine = 0; graine < 40; graine++) {
    assert.ok(GIVRES.has(conifere({ l: 3, h: 6, graine, givre: true }).params.model), `graine ${graine} givré`);
    assert.ok(!GIVRES.has(conifere({ l: 3, h: 6, graine, givre: false }).params.model), `graine ${graine} vert`);
  }
});
test('le choix givré ne change pas la hauteur du conifère', () => {
  const a = conifere({ l: 3, h: 6, graine: 5, givre: true }), b = conifere({ l: 3, h: 6, graine: 5, givre: false });
  assert.equal(a.params.height, b.params.height); assert.equal(a.scale[1], b.scale[1]);
});
test('chaque modèle givré figure dans la liste des conifères', () => {
  for (const m of GIVRES) assert.ok(CONIFERES.some(([nom]) => nom === m), m);
});
