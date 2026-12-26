import test from 'node:test'; import assert from 'node:assert/strict'; import { hauteurVue } from '../modele/dehors.mjs';
// Un conifère de hauteur h posé au sol à la distance D : sa cime est sur le rayon de pente (h + sol - 1) / D ; la hauteur retrouvée est h.
test('à travers une baie, la hauteur de la cime vue redonne celle de l’arbre à sa distance', () => {
  for (const [h, D] of [[3, 12], [6, 25], [9, 40]]) { const sol = -.25, pente = (h + sol - 1) / D; assert.ok(Math.abs(hauteurVue({ pente, D, sol }) - h) < 1e-9); }
});
