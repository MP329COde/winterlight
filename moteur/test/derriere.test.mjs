import test from 'node:test';
import assert from 'node:assert/strict';
import { derriereVitres, monter } from '../modele/derriere.mjs';
import { viseur } from '../modele/nuage.mjs';

test("le pied d'une volée vue par la vitre touche le plancher et sa tête suit la pente", () => {
  const f = monter({ a: .3, b: -.1 }, { a: 1.4, b: 0 }, { sol: 0, metre: 1 }); assert.equal(f.d0, 2.5);
  const g = monter({ a: .1, b: -.1 }, { a: 1.4, b: 0 }, { sol: 0, metre: 1 }); assert.ok(Math.abs(g.d0 - 1) < 1e-9 && Math.abs(g.h - 1.4) < 1e-9 && Math.abs(g.d1 - (1 + 1.4 / .72)) < 1e-9);
});

const scene = (extra = {}) => { const W = 1000, H = 1000, vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, W, H), q = [[-.5, .2], [.5, .2], [.5, 1.6], [-.5, 1.6]], pix = q.map(([x, y]) => vue.pixel([x, y - 1, -6])), xs = pix.map(p => p[0]), ys = pix.map(p => p[1]), boite = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], [x0, y0, x1, y1] = boite;
  const elements = [{ id: 'fenetre-1', type: 'fenêtre', boite, couleur: '#90633d' }, { id: 'escalier-1', type: 'escalier', boite: [x0 + 40, y0 + 40, x1, y1 - 5], contour: [[x0 + 60, y0 + 40], [x1, y0 + 40], [x1, y1 - 5], [x0 + 40, y1 - 5]], couleur: '#7e594e', vu_par_vitre: true, ...extra }];
  const objets = [{ id: 'fenetre-1', type: 'fenêtre', baie: { axe: 2, valeur: -5.96, contour: q }, pieces: [{ triangles: [1] }, { triangles: [1] }] }, { id: 'facade-1', type: 'mur', panneau: { axe: 2, valeur: -6, epaisseur: .1, contour: [[-3, 0], [3, 0], [3, 3], [-3, 3]] }, pieces: [] }]; return { objets, ctx: { inventaire: { elements, masques: {} }, vue, W, H, metre: .6 } }; };

test("un escalier vu par la vitre perce le mur et se construit derrière elle", () => {
  const { objets, ctx } = scene(); derriereVitres(objets, ctx); const o = objets.find(o => o.id === 'escalier-1'); assert.ok(o); assert.equal(objets[1].panneau.trous.length, 1); assert.ok(objets[0].ouverte && !objets[0].pieces[1].triangles.length);
  const z = o.pieces.flatMap(p => p.triangles.flat().map(p => p[2])), y = o.pieces.flatMap(p => p.triangles.flat().map(p => p[1])); assert.ok(Math.max(...z) < -6); assert.ok(Math.min(...y) > .1);
});
test("rien ne change quand aucun escalier n'est vu par la vitre", () => { const { objets, ctx } = scene({ vu_par_vitre: false }); derriereVitres(objets, ctx); assert.equal(objets.length, 2); assert.equal(objets[1].panneau.trous, undefined); });
