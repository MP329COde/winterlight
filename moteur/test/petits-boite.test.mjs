import test from 'node:test';
import assert from 'node:assert/strict';
import { aSaBoite, surLaFacade } from '../modele/construire.mjs';
import { buissonPose } from '../modele/dehors.mjs';

// Caméra à la hauteur 1, à plat : un pixel (u, v) d'une image 1000 × 1000, focale 1000, centre au milieu.
const vue = { rayon: (u, v) => [(u - 500) / 1000, (500 - v) / 1000, -1] };
const boite = [495, 540, 505, 580];

test('un petit objet grandi par l’ajustement reprend sa boîte, pied sur le rayon du bas', () => {
  const r = aSaBoite({ v: { x: 0, z: -5, y: .3, l: .1, h: .5, p: .3 }, vue, boite, W: 1000, H: 1000 });
  assert.ok(Math.abs(r.y - .6) < 1e-9);
  assert.ok(Math.abs(r.h - .2) < 1e-9);
  assert.ok(r.p <= .2 + 1e-9);
});

test('un objet qui tient dans sa boîte, ou un grand objet, ne change pas', () => {
  assert.equal(aSaBoite({ v: { x: 0, z: -5, y: .6, l: .05, h: .22, p: .05 }, vue, boite, W: 1000, H: 1000 }), null);
  assert.equal(aSaBoite({ v: { x: 0, z: -5, y: 0, l: 1, h: 3, p: 1 }, vue, boite: [400, 300, 600, 600], W: 1000, H: 1000 }), null);
});

test('un pied sous le sol rapproche l’objet jusqu’au sol', () => {
  const r = aSaBoite({ v: { x: 0, z: -20, y: 0, l: .2, h: 2, p: .2 }, vue, boite, W: 1000, H: 1000 });
  assert.equal(r.y, 0);
  assert.ok(-r.z < 20);
});

test('un petit buisson vu bien au-dessus du sol commence à son bas vu', () => {
  // Masque 1000 × 1000 : un carré de 30 pixels, lignes 540 à 569.
  const plages = []; for (let y = 540; y < 570; y++) plages.push(y * 1000 + 485, 30);
  const r = buissonPose({ vue, masque: { w: 1000, h: 1000, plages }, D: 5 });
  assert.ok(r.y > .6 && r.h < .2);
  assert.equal(buissonPose({ vue, masque: { w: 1000, h: 1000, plages }, D: 14 }), null);
});

test('une applique derrière sa façade est ramenée devant, au même endroit sur la photo', () => {
  const mur = { axe: 1, valeur: -4, contour: [[-2, 0], [2, 0], [2, 3], [-2, 3]] }, v = { x: 0, y: 1.2, z: -5, l: .1, h: .2, p: .1 };
  const r = surLaFacade(v, [mur], .02);
  assert.ok(r.z > -4);
  assert.ok(Math.abs((r.y - 1) / r.z - (v.y - 1) / v.z) < 1e-9);
  assert.equal(surLaFacade({ ...v, z: -3 }, [mur], .02), null);
});
