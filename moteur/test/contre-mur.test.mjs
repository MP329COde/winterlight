import test from 'node:test'; import assert from 'node:assert/strict'; import { contreLeMur } from '../modele/contre-mur.mjs';
const porte = z => ({ id: 'porte-1', volume: { x: 2, y: 0, z, l: 1, h: 2, p: .1 }, pieces: [{ triangles: [[[1.5, 0, z], [2.5, 0, z], [2, 2, z]]] }] });
const ctx = { elements: [{ id: 'porte-1', fixe_a: 'mur-1' }], faits: new Map([['mur-1', { panneau: { axe: 2, valeur: -6 } }]]) };
const vu = ([x, y, z]) => [x / -z, (y - 1) / -z];

test('un objet construit derrière son mur revient dessus sans changer d’aspect', () => {
  const o = porte(-12), avant = o.pieces[0].triangles[0].map(vu);
  assert.deepEqual(contreLeMur([o], ctx), ['porte-1']);
  assert.ok(o.volume.z > -6 && o.volume.z < -5.9);
  o.pieces[0].triangles[0].map(vu).forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(v - avant[i][k]) < 1e-9)));
});

test('un objet devant son mur ne bouge pas', () => {
  const o = porte(-5.9); assert.deepEqual(contreLeMur([o], ctx), []); assert.equal(o.volume.z, -5.9);
});

test('une porte posée sur un mur de côté, derrière son mur, est reprojetée dessus', () => {
  const o = { id: 'porte-1', plan: { axe: 0, valeur: -4 }, contour: [[-14, 0], [-13, 0], [-13, 2]], pieces: [{ triangles: [[[-4, 0, -14], [-4, 0, -13], [-4, 2, -13]]] }] }, avant = o.pieces[0].triangles[0].map(vu);
  assert.deepEqual(contreLeMur([o], { elements: ctx.elements, faits: new Map(), objets: [o, { id: 'mur-1', plan: { axe: 2, valeur: -10 } }] }), ['porte-1']);
  assert.deepEqual(o.plan, { axe: 2, valeur: -10 });
  o.pieces[0].triangles[0].forEach((p, i) => { assert.ok(p[2] > -10 && p[2] < -9.9); vu(p).forEach((v, k) => assert.ok(Math.abs(v - avant[i][k]) < 1e-9)); });
});
