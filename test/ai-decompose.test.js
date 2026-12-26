import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decompose } from '../src/ai/decompose.js';

test('décomposition : une vitre chaude et une ampoule sont repérées, le fond sombre non', () => {
  const width = 400, height = 200, data = new Uint8Array(width * height * 3).fill(30);
  const paint = (x0, y0, x1, y1, rgb) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set(rgb, (y * width + x) * 3); };
  paint(100, 50, 160, 110, [220, 160, 70]);
  paint(300, 30, 302, 32, [255, 230, 180]);
  const found = decompose({ data, width, height });
  assert.deepEqual(found.windows, [[250, 250, 400, 550]]);
  assert.equal(found.lights.length, 1);
});
