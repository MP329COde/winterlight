import test from 'node:test';
import assert from 'node:assert/strict';
import { poserSurPlancher, retenirAuGardeCorps } from '../modele/retenir.mjs';
import { boisVu, couronnePendue, neigeEpaisse, poteauxEnneiges } from '../sortie/enneige.mjs';
import { boisDeduit } from '../modele/dehors.mjs';

test('pas de plancher devant le garde-corps, les marches restent', () => {
  const sol = [[0, 5], [10, 5], [10, 12], [0, 12]], c = retenirAuGardeCorps(sol, 0, { x: [0, 6], profondeur: 9, y: .2 }, 1);
  assert.ok(c.filter(([x]) => x < 5.9).every(([, d]) => d >= 8.9 - 1e-9));
  assert.ok(c.some(([x, d]) => x === 10 && d === 5));
});
test('un garde-corps d’étage ne recoupe pas le plancher du bas', () => {
  const sol = [[0, 5], [10, 5], [10, 12], [0, 12]];
  assert.equal(retenirAuGardeCorps(sol, 0, { x: [0, 6], profondeur: 9, y: 2.5 }, 1), sol);
});
test('neige épaisse sur un toit presque blanc seulement', () => {
  assert.equal(neigeEpaisse(.3), null); assert.equal(neigeEpaisse(null), null); assert.ok(neigeEpaisse(.9) > .2);
});
test('poteaux coiffés pour le bois, pas pour le métal noir', () => {
  assert.ok(boisVu([90, 70, 55])); assert.ok(!boisVu([30, 30, 34]));
  const p = poteauxEnneiges([[0, 0, 0], [3.6, 0, 0]], 1, [90, 70, 55]);
  assert.equal(p[0].triangles.length, 3 * 12); assert.equal(p[1].triangles.length, 3 * 12);
});
test('bois déduit seulement avec ciel, neige, maison et trois conifères', () => {
  const m = (a, n) => ({ w: 100, h: 100, plages: [a, n] }), e = (id, type) => ({ id, type, couleur: '#203040', aire: 1 });
  const els = [e('c', 'ciel'), e('n', 'neige au sol'), e('m', 'maison'), e('a', 'conifère'), e('b', 'conifère'), e('d', 'conifère')];
  const masques = { c: m(0, 3000), n: m(7000, 3000), m: m(5000, 1000), a: m(3000, 10), b: m(3100, 10), d: m(3200, 10) };
  assert.ok(boisDeduit(els, masques, 100, 100)); assert.equal(boisDeduit(els.slice(0, 4), masques, 100, 100), null);
});
test('la rambarde descend sur son plancher sans que sa main courante bouge', () => {
  const l = { points: [[0, .4, -9], [6, .4, -9]], hauteur: 1 };
  assert.ok(poserSurPlancher(l, .2, 1)); assert.equal(l.points[1][1], .2); assert.ok(Math.abs(l.hauteur - 1.2) < 1e-9);
  assert.ok(!poserSurPlancher(l, -1, 1));
});
test('couronne à ruban : l’anneau reste en haut de sa boîte', () => {
  assert.equal(couronnePendue(1, 1).monte, .5); assert.ok(Math.abs(couronnePendue(1, .6).monte - .67) < 1e-9);
});
