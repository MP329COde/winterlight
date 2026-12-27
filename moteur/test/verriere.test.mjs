import test from 'node:test';
import assert from 'node:assert/strict';
import { compresser } from '../inventaire/masques.mjs';
import { abriter, estVerriere, unSiege } from '../inventaire/verriere.mjs';
import { abriterDeLaNeige, barre, parois } from '../modele/verriere.mjs';

const W = 100, H = 60, rect = (type, x0, y0, x1, y1, plus = {}) => { const b = new Uint8Array(W * H); for (let y = y0; y < y1; y++) b.fill(1, y * W + x0, y * W + x1); return { type, masque: compresser(b, W, H), score: .8, ...plus }; };
const veranda = () => [...[0, 1, 2, 3, 4, 5].map(i => rect('fenêtre', 20 + i * 10, 5, 29 + i * 10, 35)), rect('poteau', 18, 5, 20, 50, { variante: 'métal' }), rect('poteau', 80, 5, 82, 55, { variante: 'métal' })];

test('une verrière : des vitres sur des montants de métal, sans mur de maison', () => {
  assert.ok(estVerriere(veranda()));
  assert.ok(!estVerriere([...veranda(), rect('maison', 0, 0, W, H)]), 'un chalet a des murs');
  assert.ok(!estVerriere(veranda().filter(e => e.type !== 'poteau')), 'sans charpente de métal');
});

test('les meubles vus par le vitrage ouvert sont gardés, pas ceux d’à côté', () => {
  const canape = rect('canapé', 30, 35, 50, 50), dehors = rect('canapé', 0, 35, 15, 50);
  abriter([...veranda(), canape, dehors]);
  assert.equal(canape.abrite, true); assert.equal(dehors.abrite, undefined);
});

test('un siège nommé chaise, fauteuil et canapé n’est bâti qu’une fois, en fauteuil', () => {
  const l = unSiege([rect('chaise', 40, 30, 50, 50, { score: .9 }), rect('fauteuil', 40, 30, 50, 50, { score: .8 }), rect('canapé', 40, 30, 50, 50, { score: .6 }), rect('canapé', 10, 30, 35, 50)]);
  assert.deepEqual(l.map(e => e.type), ['fauteuil', 'canapé']); assert.equal(l[0].score, .9);
});

test('les vitres d’une même paroi se rangent sur le plan le mieux vu', () => {
  const p = parois([{ axe: 2, valeur: -2.6, n: 900 }, { axe: 2, valeur: -2.9, n: 50 }, { axe: 2, valeur: -6.8, n: 100 }, { axe: 0, valeur: -2.7, n: 30 }]);
  assert.deepEqual(p.map(q => [q.axe, q.valeur, q.vitres.length]), [[2, -2.6, 2], [2, -6.8, 1], [0, -2.7, 1]]);
});

test('un profilé va d’un point à l’autre, et la neige reste dehors', () => {
  const t = barre([0, 0, 0], [0, 2, 0], .1), y = t.flat().map(p => p[1]), x = t.flat().map(p => p[0]);
  assert.equal(t.length, 12); assert.deepEqual([Math.min(...y), Math.max(...y)], [0, 2]); assert.ok(Math.abs(Math.max(...x) - .05) < 1e-9);
  const nappe = { nappe: true, pieces: [{ triangles: [[[0, .2, -3], [5, .2, -3], [0, .2, 1]]] }] };
  abriterDeLaNeige([{ interieur: [[-1, -2], [1, -2], [1, -6], [-1, -6]] }, nappe]);
  assert.deepEqual(nappe.pieces[0].triangles[0].map(p => p[1]), [-.04, .2, .2]);
});
