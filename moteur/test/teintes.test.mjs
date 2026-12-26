import assert from 'node:assert/strict';
import test from 'node:test';
import { teinteLointaine } from '../modele/collines.mjs';
import { sapin } from '../sortie/scene.mjs';

test('une colline lue à la couleur du ciel est assombrie, un vrai relief garde la sienne', () => { assert.deepEqual(teinteLointaine([71, 85, 114], [150, 155, 190]), [71, 85, 114]); const c = teinteLointaine([190, 160, 150], [180, 165, 175]); assert.ok(c.every((v, k) => v < [180, 165, 175][k] * .7)); });
test('un sapin lointain reste vert', () => { for (const c of [[122, 122, 118], [30, 30, 28], [240, 230, 220]]) { const [r, g, b] = sapin(c); assert.ok(g > r && g > b); } });

test('une rangée d’arbres lointains devient un bois, des arbres proches ou isolés non', async () => {
  const { rangees } = await import('../modele/dehors.mjs'), a = (x, z) => ({ o: { volume: { x, y: 0, z, h: 8 } }, x0: 100 + x * 10, x1: 108 + x * 10, d: Math.hypot(x, z) }), l = [0, 1, 2, 3].map(x => a(x, -60)), r = rangees(l, 30);
  assert.equal(r.length, 9); assert.ok(r.every(v => v.z < -60 && v.h > 5 && v.h < 10)); assert.equal(rangees(l, 80).length, 0); assert.equal(rangees(l.slice(0, 3), 30).length, 0);
});

test('dehors, un bois éclairé par des lampes n’est pas éclairci comme s’il était sous le ciel du soir', async () => {
  const { blancs } = await import('../sortie/lumiere.mjs'), b = blancs({ elements: [{ type: 'neige au sol', couleur: '#8f9dbd', aire: 9 }] }, 'dehors'), sans = blancs({ elements: [] }, 'dehors'), bois = [104, 53, 22], gris = [90, 90, 95];
  assert.ok(b(bois).every((v, k) => Math.abs(v - sans(bois)[k]) < 1)); assert.ok(b(gris)[0] > sans(gris)[0] + 10);
});

test('la forêt se lit depuis son pied, sans les branches isolées au-dessus', async () => {
  const { bornerArbre, colonne } = await import('../modele/dehors.mjs'), b = new Uint8Array(100); for (const y of [2, 3, 60, 61, 63, 70]) b[y] = 1;
  assert.deepEqual(colonne(b, 1, 100, 0, 8), [60, 70]); assert.deepEqual(colonne(new Uint8Array(100), 1, 100, 0, 8), [-1, -1]);
  assert.ok(Math.abs(bornerArbre({ x: 0, z: -9, h: 14, l: 4, p: 4 }, { coupe: false, visible: 5, usuelle: 9, max: 30 }).h - 5.4) < 1e-9);
});

test('des pierres qui se touchent au bord de l’eau forment un muret, des rochers dispersés non', async () => {
  const { ligneDePierres } = await import('../modele/parement.mjs'), b = (id, u, v, bord = true) => ({ id, boite: [u - 20, v - 25, u + 20, v], bord }), sol = (u, v) => [u / 100, 0, -v / 100];
  const r = ligneDePierres([b('d', 235, 870), b('a', 100, 900), b('b', 145, 890), b('c', 190, 880), b('y', 500, 805), b('z', 545, 795), b('x', 180, 500)], sol); assert.deepEqual(r.ids, ['a', 'b', 'c', 'd', 'y', 'z']); assert.ok(r.points.every((p, i) => !i || p[0] > r.points[i - 1][0]));
  assert.equal(ligneDePierres([100, 200, 300, 400, 500].map((u, i) => b(`r${i}`, u, 900)), sol), null); assert.equal(ligneDePierres([100, 145, 190, 235].map((u, i) => b(`r${i}`, u, 900, false)), sol), null);
});

test('la neige reste pleine jusqu’au muret, et descend en pente ailleurs', async () => {
  const { hauteurNeige } = await import('../modele/neige.mjs'), terres = [[[-9, 5], [9, 5], [9, 30], [-9, 30]]], o = { terres, eau: -.4 }, sans = hauteurNeige(o), avec = hauteurNeige({ ...o, muret: [[-2, -5], [2, -5]] });
  assert.ok(avec(0, 5.25) > sans(0, 5.25) + .05); assert.ok(avec(0, 4.6) < -.4); assert.ok(Math.abs(avec(8, 5.25) - sans(8, 5.25)) < 1e-9);
});

test('le niveau de l’eau se lit entre l’arête et le pied du muret', async () => {
  const { niveauEau } = await import('../modele/parement.mjs'), vue = { rayon: (u, v) => [u, -v, -1] }; // à 5 unités, un point de hauteur y est vu en v = (1 - y) / 5
  assert.ok(Math.abs(niveauEau(vue, [[0, .2, .22], [0, .2, .22], [0, .2, .3]], 1) + .1) < 1e-9); assert.equal(niveauEau(vue, [], 1), null);
});

test('le muret continue tant qu’une bande sépare la terre de l’eau', async () => {
  const { prolonger } = await import('../modele/parement.mjs'), W = 1000, H = 500, terre = new Uint8Array(W * H), eau = new Uint8Array(W * H);
  for (let u = 0; u < W; u++) for (let v = 0; v < H; v++) { if (v < 250) terre[v * W + u] = 1; if (v >= (u > 200 && u < 800 ? 262 : 250)) eau[v * W + u] = 1; }
  const l = prolonger([[400, 498], [500, 498]], { terre, eau, W, H, haut: 25 }); assert.ok(Math.abs(l[0][0] - 201) < 3 && Math.abs(l.at(-1)[0] - 799) < 3); assert.ok(l.every((p, i) => Math.abs(p[1] - 498) < 3 && (!i || p[0] > l[i - 1][0])));
});

test('la marche d’un muret longe l’arête et avance vers l’œil', async () => {
  const { marcheDeRive } = await import('../modele/parement.mjs'), l = { points: [[-2, -8], [2, -8]], pixels: [[300, 900], [700, 900]] };
  assert.deepEqual(marcheDeRive(l, 400, 600, .5).map(p => p.map(v => +v.toFixed(6))), [[-1, 8], [1, 8], [1, 7.5], [-1, 7.5]]); assert.equal(marcheDeRive(l, 100, 600, .5), null);
});
