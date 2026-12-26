import test from 'node:test';
import assert from 'node:assert/strict';
import { annexe } from '../modele/interieur.mjs';

// Mur plan x = 1.6, baie de u ∈ [-.2, .3], y ∈ [0, 1.8] ; l'objet le plus lointain est à 3.
test('l’annexe ferme la baie : fond, côtés, plafond et sol, qui couvrent le cône des rayons passant par la baie', () => {
  const m = { axe: 0, valeur: 1.6 }, t = { a: -.2, b: .3, bas: 0, haut: 1.8, fond: 3 }, [mur, sol] = annexe(m, t, { mur: [1, 2, 3], sol: [9, 9, 9] });
  const pts = arr => arr.triangles.flat(); assert.ok(pts(mur).length > 0 && pts(sol).length > 0);
  const dep = 3.05, r = dep / 1.6, fond = pts(mur).filter(p => Math.abs(p[0] - dep) < 1e-9);
  assert.ok(fond.length >= 4, 'un fond à la profondeur du plus lointain objet');
  // Un rayon passant par le bord de la baie (u = .3, y = 1.8) reste dans le fond, qui est plus large que la baie.
  const zMax = Math.max(...fond.map(p => p[2])), zMin = Math.min(...fond.map(p => p[2])), yMax = Math.max(...fond.map(p => p[1])), yMin = Math.min(...fond.map(p => p[1]));
  assert.ok(zMax >= .3 * r - 1e-6 && zMin <= -.2 * r + 1e-6, 'largeur du cône');
  assert.ok(yMax >= 1 + .8 * r - 1e-6 && yMin <= Math.max(.025, 1 - r) + 1e-6, 'hauteur du cône, arrêtée au sol');
  assert.ok(pts(sol).every(p => p[1] > .01 && p[1] < .05), 'le sol est plat, à peine au-dessus du niveau zéro (celui du paysage peint)');
  assert.ok(pts(sol).every(p => p[0] >= 1.6 - 1e-9 && p[0] <= dep + 1e-9), 'le sol reste dans l’annexe');
  assert.ok(pts(mur).every(p => p[1] >= -1e-9), 'rien ne descend sous le niveau du sol');
});
