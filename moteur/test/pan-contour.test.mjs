// Un pan rectangulaire épouse le contour de la photo : sa projection touche les quatre côtés de la boîte du masque.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rentrer } from '../modele/exterieur.mjs';

const vue = { pixel: ([x, yy, z]) => (z >= 0 ? null : [500 + 500 * x / -z, 500 - 500 * yy / -z]) };
const q = (v, w) => [w, 1.5 + .2 * -v, v];
const projeter = ([a, b, c, d]) => [q(a, c), q(b, c), q(b, d), q(a, d)].map(p => vue.pixel([p[0], p[1] - 1, p[2]]));

test('un pan trop grand rentre dans le contour du masque', () => {
  const vrai = projeter([-12, -6, -3, 3]), contour = vrai.map(([x, y]) => [x, y]);
  const pan = rentrer([-16, -4, -6, 6], q, contour, 1000, 1000, vue);
  const px = pan.map(p => vue.pixel([p[0], p[1] - 1, p[2]]));
  const xs = px.map(p => p[0]), ys = px.map(p => p[1]), bx = [Math.min(...vrai.map(p => p[0])), Math.max(...vrai.map(p => p[0]))], by = [Math.min(...vrai.map(p => p[1])), Math.max(...vrai.map(p => p[1]))];
  assert.ok(Math.abs(Math.min(...xs) - bx[0]) < 8, `gauche ${Math.min(...xs)}`);
  assert.ok(Math.abs(Math.max(...xs) - bx[1]) < 8, `droite ${Math.max(...xs)}`);
  assert.ok(Math.abs(Math.min(...ys) - by[0]) < 8, `haut ${Math.min(...ys)}`);
  assert.ok(Math.abs(Math.max(...ys) - by[1]) < 8, `bas ${Math.max(...ys)}`);
});
