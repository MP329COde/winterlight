import test from 'node:test';
import assert from 'node:assert/strict';
import { hauteurDuPied } from '../modele/construire.mjs';
import { viseur } from '../modele/nuage.mjs';

// Un objet posé sur une marche ou contre un muret : son pied, vu sur la photo, est sur ce plan haut, pas au sol. Le rayon du pied, lui, le mettrait plus loin.
test('le pied d\'un objet posé plus haut que le sol donne la hauteur de son appui, pas la distance au sol', () => {
  const W = 1000, H = 600, vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, W, H), metre = 1 / 1.6, px = p => vue.pixel([p[0], p[1] - 1, p[2]]);
  const s = .3, d = 4, g = px([0, s, -d]), x1 = px([.2, s, -d]), x0 = px([-.2, s, -d]), boite = [x0[0], g[1] - 10, x1[0], g[1]].map((v, i) => i % 2 ? v / H * 1000 : v / W * 1000);
  const h = hauteurDuPied({ vue, boite, W, H, D: d, metre });
  assert.ok(Math.abs(h - s) < .03, `appui ${h} au lieu de ${s}`);
  // Un objet posé au sol, dont le pied est à la distance mesurée, n'est pas relevé.
  const sol = px([0, 0, -d]), boiteSol = [sol[0] - 10, sol[1] - 20, sol[0] + 10, sol[1]].map((v, i) => i % 2 ? v / H * 1000 : v / W * 1000);
  assert.ok(hauteurDuPied({ vue, boite: boiteSol, W, H, D: d, metre }) < .03);
  // Une distance mesurée au-delà du pied : aucun plan ne convient, l'appui reste au sol.
  assert.equal(hauteurDuPied({ vue, boite, W, H, D: 40, metre }), 0);
});
