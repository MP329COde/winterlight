import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoTrace } from '../src/ai/auto-trace.js';

// Ciel lisse en haut, neige en bas, une maison de bois à deux vitres chaudes au milieu.
function scene() {
  const width = 640, height = 360, data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let rgb = y > 260 ? [190, 200, 225] : [110, 130, 180];
    if (x > 200 && x < 440 && y > 120 && y <= 260) rgb = (x % 6 < 3 ? [100, 68, 40] : [80, 54, 32]);
    if (y > 160 && y < 220 && ((x > 240 && x < 290) || (x > 340 && x < 390))) rgb = [250, 190, 90];
    data.set(rgb, (y * width + x) * 3);
  }
  return { data, width, height };
}

test('sans modèle, une maison éclairée est tracée toute seule', () => {
  const made = autoTrace(scene());
  assert.equal(made.place, 'exterior');
  const count = kind => made.shapes.filter(shape => shape.kind === kind).length;
  assert.equal(count('window'), 2);
  assert.ok(count('volume') >= 1 && count('roof') === 1 && count('deck') === 1);
});
