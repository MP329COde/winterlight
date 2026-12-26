import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FABRIQUES } from '../modele/fabriques/index.mjs';
import { boiteDe } from '../modele/formes.mjs';
import { RONDS } from '../modele/tailles.mjs';
for (const [type, f] of Object.entries(FABRIQUES)) test(`fabrique : ${type}`, () => {
  for (const [l, h, p] of [[1, .9, .8], [.3, 2.4, .25], [4, 7, 4]]) {
    const o = { l, h, p: RONDS.has(type) ? l : p, couleur: [120, 100, 80], graine: 5, neige: true }, r = f(o), t = r.flatMap(x => x.triangles), { min, max } = boiteDe(t);
    assert.ok(t.flat(2).every(Number.isFinite)); assert.ok(t.length > 0 && t.length < 9000, `${t.length} triangles`);
    assert.ok(Math.abs(min[1]) < h * .03, `base ${min[1]}`); assert.ok(max[1] > h * .9 && max[1] < h * 1.04, `hauteur ${max[1]} pour ${h}`); assert.ok(max[0] - min[0] < l * 1.06, `largeur ${max[0] - min[0]} pour ${l}`);
    assert.deepEqual(f(o), r);
  }
});
