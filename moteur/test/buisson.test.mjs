import test from 'node:test';
import assert from 'node:assert/strict';
import { ARBRES } from '../modele/fabriques/arbres.mjs';
import { arbreDirect, bornerArbre } from '../modele/dehors.mjs';
import { teinteVue } from '../modele/collines.mjs';
import { compresser } from '../inventaire/masques.mjs';

const mesure = t => { const p = t.flat(); return { h: Math.max(...p.map(q => q[1])), bas: Math.min(...p.map(q => q[1])), r: Math.max(...p.map(q => Math.hypot(q[0], q[2]))) }; };
test('un buisson sans feuilles est une touffe de rameaux à la taille demandée', () => { const [r, n] = ARBRES.buisson({ l: 1.6, h: .8, couleur: [140, 154, 185], graine: 3, neige: true }), m = mesure(r.triangles); assert.ok(Math.abs(m.h - .8) < 1e-6 && Math.abs(m.r - .8) < 1e-6 && m.bas > -.05, JSON.stringify(m)); assert.ok(r.triangles.length > 1500 && r.triangles.length < 12000, `${r.triangles.length}`); assert.ok(r.couleur[0] < 100, 'rameaux sombres'); assert.ok(n.triangles.length); });
test('un buisson vert garde son feuillage', () => assert.deepEqual(ARBRES.buisson({ l: 1, h: 1, couleur: [50, 90, 40], graine: 3 })[0].couleur, [50, 90, 40]));
test('un buisson peut être plus large que haut, un arbre non', () => {
  const W = 200, H = 200, vue = { rayon: (u, v) => [(u - 100) / 200, (100 - v) / 200, -1] }, b = new Uint8Array(W * H); for (let y = 110; y < 120; y++) b.fill(1, y * W + 90, y * W + 110);
  const d = arbreDirect({ vue, masque: compresser(b, W, H), D: 9, type: 'buisson' }); assert.ok(d && Math.abs(d.l / d.h - 1.7) < .5, JSON.stringify(d)); assert.equal(bornerArbre({ l: 2, p: 2, h: 1 }, { visible: 1, max: 9, large: 3 }).l, 2); assert.equal(bornerArbre({ l: 2, p: 2, h: 1 }, { visible: 1, max: 9 }).l, .9);
});
test('la teinte d’un sol lointain est celle de la photo', () => { const photo = { data: new Uint8Array(300).fill(90) }, t = [[0, 1, -1], [0, 1, -1], [0, 1, -1]]; assert.deepEqual(teinteVue([t, t, t], { pixel: () => [5, 5] }, photo, 10, 10), [90, 90, 90]); assert.equal(teinteVue([t], { pixel: () => null }, photo, 10, 10), null); });
