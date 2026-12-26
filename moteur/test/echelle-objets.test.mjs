import assert from 'node:assert/strict';
import test from 'node:test';
import { mettreALaPhoto } from '../modele/echelle-objets.mjs';
import { silhouette } from '../modele/volume.mjs';

// Photo 1000 x 1000 px ; caméra à y = 1, focale 500 px.
const W = 1000, H = 1000, f = 500, vue = { pixel: ([X, Y, Z]) => Z > 0 ? [W / 2 + X / Z * f, H / 2 - Y / Z * f] : null };
const boitePx = g => { const x = g.map(p => p[0]), y = g.map(p => p[1]); return [Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)]; };

test('un livre étroit et haut est debout : largeur à la tranche, hauteur vue, face à la caméra', () => {
  const v = { x: 0, y: 1, z: 5, l: .3, h: .2, p: .2, lacet: 30 };
  mettreALaPhoto(v, { type: 'livre', boite: [500, 400, 510, 460] }, { W, H, f, metre: 1, vue });
  assert.equal(v.x, 0); assert.equal(v.y, 1); assert.equal(v.z, 5);
  assert.ok(Math.abs(v.l - .1) < 1e-9, `largeur ${v.l}`); assert.ok(Math.abs(v.h - .6) < 1e-9, `hauteur ${v.h}`);
  assert.equal(v.p, .15); assert.equal(v.lacet, 0);
});

test('un livre couché ou une assiette prend la boîte de la photo, sans bouger sa place', () => {
  for (const type of ['livre', 'assiette']) {
    const v = { x: .4, y: 1, z: 4, l: .6, h: .1, p: .5, lacet: 20 }, boite = [300, 500, 420, 540];
    mettreALaPhoto(v, { type, boite }, { W, H, f, metre: 1, vue });
    const [w, h] = boitePx(silhouette(vue, v));
    assert.ok(Math.abs(w - 120) < 2, `${type} largeur ${w}`); assert.ok(Math.abs(h - 40) < 2, `${type} hauteur ${h}`);
    assert.equal(v.x, .4); assert.equal(v.z, 4);
  }
});

test('les autres objets ne changent pas', () => {
  const v = { x: 0, y: 0, z: 3, l: 1, h: 1, p: 1, lacet: 0 };
  assert.equal(mettreALaPhoto(v, { type: 'chaise', boite: [0, 0, 10, 10] }, { W, H, f, metre: 1, vue }), v);
  assert.deepEqual([v.l, v.h, v.p], [1, 1, 1]);
});
