// Tests du module de dessin (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerImage, copier, trait, polygone, disque, coteACote } from '../io/dessin.mjs';

// Lit le pixel (x, y) sous forme [r, g, b].
const lire = (img, x, y) => {
  const i = (y * img.width + x) * 3;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
};

test('dégradé vertical', () => {
  const img = creerImage(2, 3, [0, 0, 0], [255, 255, 255]);
  assert.deepEqual(lire(img, 0, 0), [0, 0, 0]);
  assert.deepEqual(lire(img, 1, 1), [128, 128, 128]);
  assert.deepEqual(lire(img, 0, 2), [255, 255, 255]);
});

test('trait horizontal anticrénelé', () => {
  const img = creerImage(10, 10);
  trait(img, [0, 5.5], [9, 5.5], [255, 255, 255], { epaisseur: 1 });
  assert.deepEqual(lire(img, 4, 5), [255, 255, 255]);
  assert.deepEqual(lire(img, 4, 4), [0, 0, 0]);
  assert.deepEqual(lire(img, 4, 6), [0, 0, 0]);
});

test('trait oblique, pixels sur la ligne et loin de la ligne', () => {
  const img = creerImage(10, 10);
  trait(img, [0, 0], [9, 9], [255, 255, 255], { epaisseur: 1 });
  assert.deepEqual(lire(img, 4, 4), [255, 255, 255]);
  assert.deepEqual(lire(img, 4, 0), [0, 0, 0]);
});

test('trait aux extrémités à 1e7 pixels : rapide et correct', () => {
  const img = creerImage(10, 10);
  const debut = performance.now();
  trait(img, [-1e7, -1e7], [1e7, 1e7], [255, 0, 0], { epaisseur: 1 });
  const duree = performance.now() - debut;
  assert.ok(duree < 200, `trop lent : ${duree} ms`);
  assert.deepEqual(lire(img, 5, 5), [255, 0, 0]);
  assert.deepEqual(lire(img, 0, 9), [0, 0, 0]);
});

test('coordonnées NaN ou infinies ignorées', () => {
  const img = creerImage(6, 6, [10, 20, 30]);
  const avant = Uint8Array.from(img.data);
  trait(img, [NaN, 1], [4, 4], [255, 255, 255]);
  trait(img, [0, 0], [Infinity, 3], [255, 255, 255]);
  assert.deepEqual(img.data, avant);
});

test('polygone concave en L', () => {
  const img = creerImage(10, 10);
  const L = [[1, 1], [9, 1], [9, 4], [4, 4], [4, 9], [1, 9]];
  polygone(img, L, [255, 255, 255]);
  assert.deepEqual(lire(img, 2, 2), [255, 255, 255]);
  assert.deepEqual(lire(img, 2, 7), [255, 255, 255]);
  assert.deepEqual(lire(img, 6, 6), [0, 0, 0]);
  assert.deepEqual(lire(img, 0, 0), [0, 0, 0]);
});

test('disque plein', () => {
  const img = creerImage(10, 10);
  disque(img, [5, 5], 2, [255, 0, 0]);
  assert.deepEqual(lire(img, 5, 5), [255, 0, 0]);
  assert.deepEqual(lire(img, 0, 0), [0, 0, 0]);
  assert.deepEqual(lire(img, 9, 9), [0, 0, 0]);
});

test('copier applique la clarté, bornée à 0..255', () => {
  const img = creerImage(1, 1, [100, 200, 255]);
  assert.deepEqual(lire(copier(img, { clarte: 2 }), 0, 0), [200, 255, 255]);
  assert.deepEqual(lire(copier(img, { clarte: 0.5 }), 0, 0), [50, 100, 128]);
  assert.deepEqual(lire(img, 0, 0), [100, 200, 255]);
});

test('coteACote assemble deux images de même hauteur', () => {
  const a = creerImage(2, 2, [255, 0, 0]);
  const b = creerImage(3, 2, [0, 0, 255]);
  const c = coteACote(a, b);
  assert.equal(c.width, 5);
  assert.equal(c.height, 2);
  assert.deepEqual(lire(c, 1, 0), [255, 0, 0]);
  assert.deepEqual(lire(c, 2, 0), [0, 0, 255]);
  assert.deepEqual(lire(c, 4, 1), [0, 0, 255]);
  assert.throws(() => coteACote(a, creerImage(3, 3)));
});
