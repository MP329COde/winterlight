import test from 'node:test'; import assert from 'node:assert/strict'; import { conifere } from '../sortie/natifs.mjs'; import { coupeAuBord } from '../modele/dehors.mjs'; import { compresser } from '../inventaire/masques.mjs';
// Un arbre coupé par le bord gauche : son tronc est caché sous le feuillage voisin, il n'est pas dessiné jusqu'au sol.
test('un conifère coupé par le bord, relevé, n’a pas de tronc visible jusqu’au sol', () => {
  const avec = conifere({ l: 1, h: 4, graine: 2, degage: 1.5 }), sans = conifere({ l: 1, h: 4, graine: 2, degage: 1.5, sansTronc: true });
  assert.ok(avec.tronc); assert.equal(sans.tronc, undefined); assert.equal(sans.monte, 1.5); assert.deepEqual(sans.scale, avec.scale);
});
// Le bord gauche ou droit coupe l'arbre ; un arbre entier, au milieu de la photo, ne l'est pas.
test('un masque qui touche le bord gauche ou droit est un arbre coupé par le bord', () => {
  const w = 100, h = 100, bord = compresser(Uint8Array.from({ length: w * h }, (_, i) => (i % w) < 5 ? 1 : 0), w, h), milieu = compresser(Uint8Array.from({ length: w * h }, (_, i) => (i % w) > 40 && (i % w) < 60 && Math.floor(i / w) > 40 && Math.floor(i / w) < 60 ? 1 : 0), w, h);
  assert.equal(coupeAuBord(bord), true); assert.equal(coupeAuBord(milieu), false);
});
