import test from 'node:test'; import assert from 'node:assert/strict'; import { axeAuBord, sansCiel } from '../modele/dehors.mjs'; import { compresser } from '../inventaire/masques.mjs';

const W = 200, H = 100, masque = f => compresser(Uint8Array.from({ length: W * H }, (_, i) => f(i % W, Math.floor(i / W)) ? 1 : 0), W, H);
// Une demi-couronne : tronc de 4 colonnes au bord gauche, branches de plus en plus courtes vers l'intérieur.
const moitie = (x, y) => y < 80 && (x < 4 || (x < 40 && y < 60 - x));

test('un arbre coupé sur son tronc : l’axe est au bord, les branches donnent la demi-largeur', () => {
  const g = axeAuBord(masque(moitie)), d = axeAuBord(masque((x, y) => moitie(W - 1 - x, y)));
  assert.deepEqual(g, { u: 3, dedans: 40 }); assert.deepEqual(d, { u: W - 3, dedans: W - 40 });
});
test('un arbre entier, ou dont l’axe est dans l’image, n’est pas doublé', () => {
  assert.equal(axeAuBord(masque((x, y) => x > 80 && x < 120 && y < 80)), null);
  assert.equal(axeAuBord(masque((x, y) => x < 60 && y < 80 && (Math.abs(x - 30) < 3 || y < 40))), null);
  // Trop petit sur l'image pour être un arbre de premier plan.
  assert.equal(axeAuBord(masque((x, y) => x < 30 && y < 20)), null);
});
test('seule une large bande sans ciel ferme la vue', () => {
  const ciel = Uint8Array.from({ length: W * H }, (_, i) => { const x = i % W; return i / W < 40 && x >= 10 && x < 150 && !(x >= 70 && x < 80) ? 1 : 0; }), clos = sansCiel([ciel], W, H);
  assert.equal(clos[5], 0); assert.equal(clos[75], 0); assert.equal(clos[100], 0); assert.equal(clos[180], 1);
});
