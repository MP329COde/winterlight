import test from 'node:test'; import assert from 'node:assert/strict'; import { hauteurVue } from '../modele/dehors.mjs';
// Pied au-dessus de l'horizon : son point est sur son rayon (y = 1 + pente_pied * D), et la cime sur son rayon. La hauteur vue est l'écart entre les deux.
test('cime vue depuis un pied posé sur son rayon', () => {
  for (const [pt, pb, D] of [[.12, .03, 60], [.05, .01, 40], [.3, .1, 20]]) {
    const yb = 1 + pb * D, h = hauteurVue({ pente: pt, D, sol: yb });
    assert.ok(Math.abs(h - (1 + pt * D - yb)) < 1e-9);
    assert.ok(Math.abs((yb + h) - (1 + pt * D)) < 1e-9);
  }
});
