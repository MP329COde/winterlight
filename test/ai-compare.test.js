import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare } from '../src/ai/compare.js';

// Image de test : dégradé lisse avec un motif, luminance toujours > 0.
function makeImage(width, height, factor = 1) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const motif = (x + y) % 16 < 8 ? 30 : 0;
      data[o] = Math.round((60 + x * 2 + motif) * factor);
      data[o + 1] = Math.round((80 + y * 3) * factor);
      data[o + 2] = Math.round((100 + motif) * factor);
      data[o + 3] = 255;
    }
  }
  return { data, width, height };
}

test('images identiques : score 100, light 1, warmth 0, heat transparent', () => {
  const photo = makeImage(64, 36);
  const render = makeImage(64, 36);
  const r = compare(photo, render);
  assert.equal(r.score, 100);
  assert.equal(r.light, 1);
  assert.equal(r.warmth, 0);
  assert.equal(r.heat.width, 320);
  assert.equal(r.heat.height, 180);
  for (let i = 3; i < r.heat.data.length; i += 4) {
    assert.equal(r.heat.data[i], 0);
  }
});

test('rendu plus sombre : light < 1 et lum négatif dans chaque cellule', () => {
  const photo = makeImage(64, 36, 1);
  const render = makeImage(64, 36, 0.5);
  const r = compare(photo, render);
  assert.ok(r.light < 1, `light attendu < 1, obtenu ${r.light}`);
  assert.equal(r.cells.length, 8 * 5);
  for (const cell of r.cells) {
    assert.ok(cell.lum < 0, `cellule ${cell.col},${cell.row} : lum ${cell.lum}`);
  }
});
