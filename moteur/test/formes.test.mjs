import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boiteDe, coussin, cylindre, pave, poser, sphere, volume } from '../modele/formes.mjs';
import { aireContour, couper, fenetre, prisme, retrecir } from '../modele/contours.mjs';

const proche = (a, b, t = 1e-9) => assert.ok(Math.abs(a - b) <= t, `${a} au lieu de ${b}`);
const taille = t => { const { min, max } = boiteDe(t); return max.map((v, k) => v - min[k]); };
test('dimensions et volumes exacts', () => {
  for (const [t, d, v, tol] of [[pave(2, 1, 3), [2, 1, 3], 6, 1e-9], [cylindre(1, 2, 48), [2, 2, 2], 2 * Math.PI, .05], [cylindre(1, 3, 48, 0), [2, 3, 2], Math.PI, .03], [sphere(1, 2, .5, 32), [2, 4, 1], 4 / 3 * Math.PI, .15]]) {
    taille(t).forEach((x, k) => proche(x, d[k], 1e-6)); proche(boiteDe(t).min[1], 0); proche(volume(t), v, tol);
  }
  const c = coussin(.5, .45, .15); taille(c).forEach((x, k) => proche(x, [.5, .45, .15][k], 1e-6)); assert.ok(volume(c) > .012 && volume(c) < .5 * .45 * .15);
});
test('poser : lacet puis inclinaison', () => {
  const p = (o, q) => poser([[q, q, q]], o)[0][0];
  p({ lacet: 90 }, [0, 0, 1]).forEach((x, k) => proche(x, [1, 0, 0][k])); p({ inclinaison: 90 }, [0, 1, 0]).forEach((x, k) => proche(x, [0, 0, 1][k]));
  proche(volume(poser(pave(1, 1, 1), { echelle: [-1, 2, 1], position: [5, 5, 5] })), 2, 1e-9);
});
test('prisme en L dans les deux sens', () => { const L = [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]]; proche(volume(prisme(L, .5)), 1.5); proche(volume(prisme(L.toReversed(), .5)), 1.5); });
test('contours coupés et rentrés', () => {
  proche(Math.abs(aireContour(couper([[0, 0], [2, 0], [2, 2], [0, 1]], 0, 0, 1))), 1.25);
  proche(aireContour(retrecir([[0, 0], [1, 0], [1, 1], [0, 1]], .1)), .64); assert.deepEqual(retrecir([[0, 0], [1, 0], [1, 1], [0, 1]], .6), []);
});
test('fenêtre de pignon : tout reste dans le contour', () => {
  const dans = ([x, y]) => x > -1e-9 && x < 2 + 1e-9 && y > -1e-9 && y < 1 + x / 2 + 1e-9, f = fenetre([[0, 0], [2, 0], [2, 2], [0, 1]], { montants: [1], traverses: [.8] });
  assert.ok(f.cadre.length > 40 && f.vitre.length === 2); assert.ok([...f.cadre, ...f.vitre].flat().every(dans)); assert.ok(volume(f.cadre) > 0);
});

test('un pavé aux arêtes rondes garde ses cotes et se ferme', async () => {
  const { arrondi, boiteDe, volume } = await import('../modele/formes.mjs'), t = arrondi(2, 1, .5, .1), b = boiteDe(t); assert.ok(Math.abs(b.max[0] - 1) < 1e-9 && Math.abs(b.min[1]) < 1e-9 && Math.abs(b.max[1] - 1) < 1e-9 && Math.abs(b.max[2] - .25) < 1e-9); const v = volume(t); assert.ok(v > .9 && v < 1, `${v}`);
});
