import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cut } from '../src/ai/wand.js';

function picture(width, height, paint) {
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 3);
  return { data, width, height };
}

test('un cadre large autour d’un toit en pente en rend le contour', () => {
  // Triangle sombre sur ciel clair, avec un peu de grain.
  const image = picture(200, 120, (x, y) => y > 30 + Math.abs(x - 100) * .8 && y < 90 ? [40 + (x * 7 % 20), 30, 30] : [150, 170, 210 + (y % 9)]);
  const found = cut(image, [100, 150, 900, 850]);
  const [x0, y0, x1, y1] = found.box;
  assert.ok(x0 < 220 && x1 > 780 && y0 > 200 && y0 < 320 && y1 > 700 && y1 < 790, `${found.box}`);
  assert.ok(found.polygon.length >= 3 && found.polygon.length <= 30, `${found.polygon.length}`);
});

test('un cadre minuscule ne donne rien', () => {
  assert.equal(cut(picture(100, 100, () => [0, 0, 0]), [500, 500, 510, 510]), null);
});
