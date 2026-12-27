import test from 'node:test'; import assert from 'node:assert/strict'; import { chapeau, pan } from '../modele/exterieur.mjs'; import { facadesEnPignon, sousDroite } from '../modele/pignon-facade.mjs'; import { clotureSurPoteaux } from '../modele/cloture.mjs';
test('un petit toit posé sur une cheminée en est le chapeau, pas un pan', () => {
  const els = [{ type: 'cheminée de toit', boite: [668, 243, 700, 285] }];
  assert.ok(chapeau({ boite: [668, 242, 698, 260] }, els)); assert.ok(!chapeau({ boite: [478, 239, 834, 462] }, els));
});
test('une façade s’arrête sous une pente', () => {
  const c = sousDroite([[0, 0], [4, 0], [4, 4], [0, 4]], 4, -.5, 0);
  assert.deepEqual(c.map(p => p.map(v => Math.round(v * 100) / 100)), [[0, 0], [4, 0], [4, 2], [0, 4]]);
});
// Caméra à 1 de haut, qui regarde droit vers -z ; image de 1000 × 1000, focale 1000.
const vue = { rayon: (u, v) => { const d = [(u - 500) / 1000, (500 - v) / 1000, -1], n = Math.hypot(...d); return d.map(x => x / n); }, pixel: ([x, y, z]) => z >= 0 ? null : [500 - 1000 * x / z, 500 + 1000 * y / z] };
const px = (x, y, z) => vue.pixel([x, y - 1, z]);
test('la façade au bout d’un long toit devient son pignon quand la pointe du toit y tombe', () => {
  const t = [[-2, 3, -10], [-2, 2, -8], [6, 2, -8], [6, 3, -10]], r = [[-2, 3, -10], [-2, 2, -12], [6, 2, -12], [6, 3, -10]];
  const toit = (id, points) => ({ id, type: 'toit', pan: { points, epaisseur: .07 }, pieces: [{ triangles: pan(points, .07) }] });
  const mur = { id: 'facade-1', type: 'mur', panneau: { axe: 0, valeur: -2.5, epaisseur: .1, contour: [[-12, 0], [-8, 0], [-8, 3.5], [-12, 3.5]] }, pieces: [{ triangles: [] }] };
  const [u, v] = px(-2.5, 3, -10);
  facadesEnPignon([toit('toit-1', t), toit('revers-toit-1', r), mur], { inventaire: { elements: [{ id: 'toit-1', type: 'toit', contour: [[u, v], [u + 100, v + 80], [u - 100, v + 80]] }] }, vue, W: 1000, H: 1000, metre: 1 });
  assert.ok(mur.pignon); assert.ok(Math.max(...mur.panneau.contour.map(p => p[1])) < 3); assert.ok(mur.panneau.contour.length > 4);
  assert.ok(t.length === 4 && mur.pieces[0].triangles.length > 0);
});
test('une clôture en biais se bâtit sur ses poteaux, du sol à leur tête', () => {
  const poteau = (id, x, z) => { const [u, bas] = px(x, 0, z), [, haut] = px(x, 1, z); return { id, type: 'poteau', boite: [u - 6, haut, u + 6, bas] }; };
  const posts = [poteau('p1', .5, -6), poteau('p2', 1.6, -4)], boite = [500, 500, 1000, 1000];
  const c = clotureSurPoteaux({ id: 'garde-corps-1', boite }, { inventaire: { elements: posts }, nuage: { vue }, W: 1000, H: 1000, metre: 1 });
  assert.equal(c.points.length, 2); assert.ok(Math.abs(c.hauteur - 1) < .02); assert.ok(Math.abs(c.points[0][2] + 6) < .05); assert.deepEqual(c.montants, ['p1', 'p2']);
  assert.equal(clotureSurPoteaux({ id: 'g', boite }, { inventaire: { elements: [posts[0]] }, nuage: { vue }, W: 1000, H: 1000, metre: 1 }), null);
});
