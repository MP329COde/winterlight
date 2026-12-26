import test from 'node:test';
import assert from 'node:assert/strict';
import { auvent, marchesAuMur, redresserPorte } from '../modele/auvent.mjs';
// Caméra droite à y = 1, focale 1000 px, image 1000 × 1000 : un point (x, y, z) tombe en u = 500 + 1000 x / −z.
const W = 1000, H = 1000, vue = { rayon: (u, v) => [(u - 500) / 1000, (500 - v) / 1000, -1] }, px = (x, y, z) => [500 + 1000 * x / -z, 500 - 1000 * (y - 1) / -z];
const mur = { axe: 0, valeur: 2, contour: [[-14, 0], [-6, 0], [-6, 4], [-14, 4]] }, base = { murs: [mur], vue, W, H, metre: 1, focale: 1000 };
const [ug] = px(2, 0, -10), [up, vb] = px(1, .4, -10), [, vh] = px(1, 2.6, -10);
const toit = { boite: [up - 22, vh - 25, ug, vh] }, poteau = { boite: [up - 6, vh, up + 6, vb] };
test('le mur donne la distance, le poteau la saillie et les hauteurs', () => {
  const a = auvent({ ...base, toit, poteau }); assert.ok(a); assert.ok(Math.abs(a.poteau[0] - 1) < .02 && Math.abs(a.poteau[1] + 10) < .05); assert.ok(Math.abs(a.bas - .4) < .02 && Math.abs(a.haut - 2.6) < .02); assert.ok(a.x[1] < 1 && a.z[0] < a.z[1]);
});
test('sans poteau sous lui, ou loin de tout mur de côté, pas de porche', () => {
  assert.equal(auvent({ ...base, toit, poteau: { boite: [100, vh, 112, vb] } }), null); assert.equal(auvent({ ...base, murs: [], toit, poteau }), null); assert.equal(auvent({ ...base, murs: [{ ...mur, contour: [[-40, 0], [-30, 0], [-30, 4]] }], toit, poteau }), null);
});
test('une porte de travers redevient un rectangle, une porte droite ne change pas', () => {
  const p = redresserPorte({ k: 2, pente: 40, a: 0, b: 2.3, bas: 0, haut: 2.8, contour: [[0, 0], [2.3, 0], [2.3, 2.8], [0, .8]] }); assert.equal(p.contour[2][1], p.contour[3][1]); assert.ok(p.b - p.a <= p.haut * .5 + 1e-9 && p.haut > 2 && p.haut < 2.8);
  const d = { pente: 0, a: 0, b: 1, bas: 0, haut: 2, contour: [] }; assert.equal(redresserPorte(d), d);
});
test('le bord de l’auvent contre le mur donne son dessus et son dessous', () => {
  const [u, a] = px(2, 3, -10), [, b] = px(2, 2.7, -10), t = { boite: [up - 22, a, u, b], contour: [[u, a], [u, b], [up - 22, b], [up - 22, a]] }, r = auvent({ ...base, toit: t, poteau }); assert.ok(Math.abs(r.haut - 2.7) < .02 && Math.abs(r.epaisseur - .3) < .02);
});
test('des marches contre le mur, devant le plancher, descendent en s’éloignant du mur', () => {
  const p = (x, y, z) => px(x, y, z), c = [p(2, .5, -8), p(2, .1, -8), p(.8, 0, -8), p(.8, .2, -8), p(1.4, .5, -9)], us = c.map(q => q[0]), vs = c.map(q => q[1]), e = { boite: [Math.min(...us), Math.min(...vs), Math.max(...us), Math.max(...vs)], contour: c }, a = { x: [2, 1], z: [-12, -9.5], bas: .6 };
  const r = marchesAuMur(e, a, base); assert.ok(r); assert.ok(Math.abs(r.points[1][1] - .5) < .02 && Math.abs(r.points[0][0] - .8) < .05 && Math.abs(r.largeur - 1.5) < .05); assert.equal(r.marches, 3);
  assert.equal(marchesAuMur(e, { ...a, z: [-10, -6] }, base), null);
});
