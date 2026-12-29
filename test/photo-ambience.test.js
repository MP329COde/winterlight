import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../src/editor/photo-ambience.js';

const image = paint => Uint8ClampedArray.from(Array.from({ length: 64 * 36 }, (_, i) => paint(i % 64, Math.floor(i / 64))).flat());

test('photo chaude et sombre avec une lampe : teinte chaude et un foyer à sa place', () => {
  const { settings, lights } = analyse(image((x, y) => x > 46 && x < 50 && y > 8 && y < 12 ? [255, 220, 150, 255] : [60, 35, 20, 255]));
  assert.ok(settings.colorTemperature > 0);
  assert.equal(lights.length, 1);
  assert.ok(Math.abs(lights[0].u - .75) < .05);
});

test('photo froide et uniforme : teinte froide, aucune lumière ajoutée', () => {
  const { settings, lights } = analyse(image(() => [70, 90, 130, 255]));
  assert.ok(settings.colorTemperature < 0);
  assert.equal(lights.length, 0);
});
