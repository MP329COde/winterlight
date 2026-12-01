import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spanViewOffset } from '../src/span-layout.js';

const url = (query) => new URLSearchParams(query);
// Deux écrans côte à côte (1920 × 1080 puis 1280 × 720 plus haut) : rectangle englobant 3200 × 1280.
const base = { vx: 0, vy: 0, vw: 1920, vh: 1080, sx: 0, sy: -200, sw: 3200, sh: 1280 };
const build = (overrides) => new URLSearchParams(Object.entries({ ...base, ...overrides }).map(([k, v]) => [k, String(v)]));

test('premier écran : tranche gauche du panorama, cadre entier en largeur', () => {
  const offset = spanViewOffset(build({ vx: 0, vy: 0, vw: 1920, vh: 1080 }));
  assert.deepEqual(offset, { fullWidth: 3200, fullHeight: 1280, x: 0, y: 200, width: 1920, height: 1080, aspect: 3200 / 1280 });
});

test('second écran : décalé de sa position dans le rectangle englobant', () => {
  const offset = spanViewOffset(build({ vx: 1920, vy: -200, vw: 1280, vh: 720 }));
  assert.equal(offset.x, 1920);
  assert.equal(offset.y, 0);
  assert.equal(offset.width, 1280);
  assert.equal(offset.height, 720);
  assert.equal(offset.fullWidth, 3200);
});

test('positions négatives (écran à gauche du principal)', () => {
  const offset = spanViewOffset(url('vx=-2560&vy=0&vw=2560&vh=1440&sx=-2560&sy=0&sw=4480&sh=1440'));
  assert.equal(offset.x, 0);
  assert.equal(offset.width, 2560);
  assert.equal(offset.fullWidth, 4480);
});

test('écran unique : le panorama tient entier dans la fenêtre', () => {
  const offset = spanViewOffset(build({ vx: 0, vy: 0, vw: 1920, vh: 1080, sx: 0, sy: 0, sw: 1920, sh: 1080 }));
  assert.deepEqual([offset.x, offset.y, offset.width, offset.height], [0, 0, 1920, 1080]);
  assert.equal(offset.aspect, 1920 / 1080);
});

test('géométrie absente, non numérique ou vide : pas de répartition', () => {
  assert.equal(spanViewOffset(url('wallpaper=1&monitor=0&screen=A')), null);
  assert.equal(spanViewOffset(url('vx=abc&vy=0&vw=1&vh=1&sx=0&sy=0&sw=1&sh=1')), null);
  assert.equal(spanViewOffset(url('vx=&vy=0&vw=1&vh=1&sx=0&sy=0&sw=1&sh=1')), null);
  assert.equal(spanViewOffset(null), null);
});

test('dimensions non positives refusées', () => {
  assert.equal(spanViewOffset(build({ vw: 0 })), null);
  assert.equal(spanViewOffset(build({ sh: -1 })), null);
});

test('écran hors du rectangle englobant refusé', () => {
  assert.equal(spanViewOffset(build({ vx: 3000, vy: 0, vw: 1920, vh: 1080 })), null);
});
