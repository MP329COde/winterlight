import test from 'node:test';
import assert from 'node:assert/strict';
import { formeLit, garnirLit, poserLit, DESSUS } from '../modele/lit.mjs';

const lit = []; for (let x = -.8; x <= 1.2; x += .1) for (let z = -3.8; z <= -2.4; z += .1) lit.push([x, .35, z]);
const bornes = [[-2, 2], null, [-4, 0]];

test('la tête du lit est du côté des oreillers, parallèle aux murs', () => {
  const r = poserLit({ lit, oreillers: [[1.2, .6, -3.4], [1.3, .6, -2.9]], bornes, metre: .6 });
  assert.equal(Math.round(r.lacet), -90); assert.ok(r.p > r.l && r.tete && r.y === 0);
  const g = poserLit({ lit, oreillers: [[-.8, .6, -3.4], [-.9, .6, -2.9]], bornes, metre: .6 });
  assert.equal(Math.round(g.lacet), 90);
});
test('sans oreillers, le lit n’est pas déplacé', () => assert.equal(poserLit({ lit, oreillers: [[1.2, .6, -3]], bornes, metre: .6 }), null));
test('un oreiller enfoncé remonte sur le matelas', () => {
  const v = { x: 0, y: 0, z: -3, l: 1, h: .6, p: 1.3, lacet: 0, tete: true };
  const objets = [{ id: 'l', type: 'lit', volume: v, pieces: formeLit({ l: 1, h: .6, p: 1.3, couleur: [200, 200, 200] }) },
    { id: 'c', type: 'coussin', volume: { x: 0, y: .1, z: -3.3, l: .3, h: .2, p: .1 }, pieces: [{ couleur: [1, 1, 1], triangles: [[[0, .1, -3.3], [.1, .1, -3.3], [0, .2, -3.3]]] }] }];
  garnirLit(objets, { inventaire: { elements: [], masques: {} }, vue: null, W: 1, H: 1, metre: .6 });
  assert.ok(Math.abs(objets[1].volume.y - .6 * DESSUS) < 1e-9); assert.equal(objets[1].support, 'l');
});
