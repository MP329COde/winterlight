import test from 'node:test'; import assert from 'node:assert/strict'; import { cacheDeduit } from '../modele/cache-deduit.mjs';
const vue = { pixel: ([x, y, z]) => z < 0 ? [500 + 500 * x / -z, 500 - 500 * y / -z] : null };
const carre = (z, c) => [{ triangles: [[[-c, 1 - c, z], [c, 1 - c, z], [c, 1 + c, z]], [[-c, 1 - c, z], [c, 1 + c, z], [-c, 1 + c, z]]] }];
const elements = [{ id: 'cadeau-1', type: 'cadeau', boite: [450, 450, 550, 550] }];
const scene = () => [{ id: 'cadeau-1', type: 'cadeau', pieces: carre(-5, .5) }, { id: 'canape-dossier-1', type: 'coussin', deduit: true, pieces: carre(-2, .3) }];

test('un coussin inventé devant un cadeau vu est retiré', () => {
  const o = scene(); assert.deepEqual(cacheDeduit(o, { elements, vue, W: 1000, H: 1000 }), ['canape-dossier-1']); assert.deepEqual(o.map(x => x.id), ['cadeau-1']);
});

test('un coussin inventé derrière le cadeau, ou à côté, reste', () => {
  const derriere = scene(); derriere[1].pieces = carre(-8, 1); assert.deepEqual(cacheDeduit(derriere, { elements, vue, W: 1000, H: 1000 }), []);
  const cote = scene(); cote[1].pieces = cote[1].pieces.map(q => ({ triangles: q.triangles.map(t => t.map(([x, y, z]) => [x + 1.5, y, z])) })); assert.deepEqual(cacheDeduit(cote, { elements, vue, W: 1000, H: 1000 }), []);
});
