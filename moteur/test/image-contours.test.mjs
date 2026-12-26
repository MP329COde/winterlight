import test from 'node:test'; import assert from 'node:assert/strict';
import { devantQui, teinteCellules } from '../modele/exterieur.mjs'; import { compresser } from '../inventaire/masques.mjs';
const W = 200, H = 120, f = 100, vue = { rayon: (u, v) => [(u - W / 2) / f, (H / 2 - v) / f, -1], pixel: p => [W / 2 - p[0] / p[2] * f, H / 2 + p[1] / p[2] * f] };

test('la teinte d’un mur se lit là où il est devant tous les autres, sur la médiane demandée', () => {
  const carre = [[-1, 0], [1, 0], [1, 2], [-1, 2]], pres = { axe: 2, valeur: -5, contour: carre }, loin = { axe: 2, valeur: -8, contour: [[-4, -1], [4, -1], [4, 3], [-4, 3]] };
  assert.equal(devantQui(vue, [100, 60], [loin, pres]), 1); assert.equal(devantQui(vue, [140, 60], [loin, pres]), 0); assert.equal(devantQui(vue, [100, 2], [loin, pres]), -1);
  // Mur noir avec un tiers de lampes et de boiseries claires : la médiane reste noire, la moitié claire seule ne l'est plus.
  const data = new Uint8Array(30 * 3).map((_, i) => i < 57 ? 20 : 180), pixels = Array.from({ length: 30 }, (_, i) => [i, 0]), photo = { width: 30, height: 1, data };
  assert.deepEqual(teinteCellules(photo, pixels, 0), [20, 20, 20]); assert.deepEqual(teinteCellules(photo, pixels), [180, 180, 180]);
});
