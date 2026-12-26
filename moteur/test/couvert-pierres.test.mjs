import test from 'node:test'; import assert from 'node:assert/strict';
import { centreDeTable, dresser } from '../modele/dresser.mjs'; import { moellons } from '../modele/moellons.mjs'; import { socle } from '../modele/etage.mjs';

const borne = (pieces, k) => { const v = pieces.flatMap(p => p.triangles.flat()).map(p => p[k]); return [Math.min(...v), Math.max(...v)]; };

test('un chemin de table remplit le contour vu, posé sur le plateau', () => {
  const c = centreDeTable([[-.15, -.8], [.15, -.8], [.15, .8], [-.15, .8]], { long: 1, monde: (u, w) => [u, w - 2], y: .45, metre: 1 });
  const [x0, x1] = borne(c.pieces, 0), [y0, y1] = borne(c.pieces, 1), [z0, z1] = borne(c.pieces, 2);
  assert.ok(x1 - x0 > .2 && x1 - x0 < .5); assert.ok(y0 > .44 && y1 < .62); assert.ok(z0 < -2.7 && z1 > -1.3); assert.ok(c.volume.l < .5 && c.volume.p > 1.4);
});

test('sur une table dressée, une tasse élancée devient un verre à pied', () => {
  const obj = (id, type, x, z, l, h) => ({ id, type, volume: { x, y: .44, z, l, h, p: l }, pieces: [{ couleur: [200, 200, 200], triangles: [[[x, .44, z], [x + l, .44, z], [x, .44 + h, z]]] }] });
  const table = { type: 'table à manger', volume: { x: 0, y: 0, z: -2, l: 1, h: .45, p: 2, lacet: 0 }, pieces: [{ couleur: [100, 60, 30], triangles: [] }] };
  const verre = obj('v', 'tasse', .2, -1.8, .08, .1), mug = obj('m', 'tasse', -.2, -1.8, .08, .1), plats = [-.2, 0, .2].map((x, i) => obj('a' + i, 'assiette', x, -2.2, .2, .02));
  dresser([table, verre, mug, ...plats], { metre: 1, aspect: 16 / 9, elements: [{ id: 'v', boite: [0, 0, 20, 70] }, { id: 'm', boite: [0, 0, 30, 45] }] });
  assert.ok(verre.pieces.some(p => p.opacite < 1)); assert.ok(!mug.pieces.some(p => p.opacite < 1));
});

test('les moellons couvrent la face sans la dépasser, en saillie', () => {
  const p = moellons({ o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1], L: 1.2, H: .9, couleur: [90, 70, 50] });
  const [x0, x1] = borne(p, 0), [y0, y1] = borne(p, 1), [z0, z1] = borne(p, 2);
  assert.ok(x0 > -.02 && x1 < 1.22 && y0 > -.02 && y1 < .92); assert.ok(z0 >= 0 && z1 > .02 && z1 < .1); assert.equal(p.length, 3);
});

test('un pan de pierre bas devient un socle maçonné au sol', () => {
  const s = socle({ id: 'pan-de-pierre-1', couleur: '#4e3624', boite: [0, 758, 201, 1000] }, { x: [-2.6, -1.6], z: [-3, -1.8], haut: .3, metre: 1 });
  assert.equal(s.volume.y, 0); assert.equal(s.volume.h, .3); assert.ok(borne(s.pieces, 1)[1] < .4); assert.equal(socle({ id: 'x', couleur: '#000000', boite: [0, 0, 1, 1] }, { x: [0, .1], z: [0, .1], haut: .3, metre: 1 }), null);
});

import { trumeaux } from '../modele/interieur.mjs';
test('un pan de mur au milieu d’une baie la coupe en deux', () => {
  const gw = 20, dans = new Uint8Array(200), acc = new Uint8Array(200), cases = [];
  for (let y = 0; y < 10; y++) for (let x = 0; x < 20; x++) { if (x >= 8 && x < 12) dans[y * gw + x] = 1; else cases.push(y * gw + x); }
  assert.equal(trumeaux(cases, dans, acc, gw).length, 2); assert.equal(trumeaux(cases, new Uint8Array(200), acc, gw).length, 1);
});
