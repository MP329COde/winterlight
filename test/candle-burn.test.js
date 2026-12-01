import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candleBurnFraction } from '../src/fireplace-scene.js';

const at = (h, m = 0) => new Date(2026, 0, 15, h, m);

test('les bougies sont pleines à 6 h et se consument jusqu’à un quart à minuit', () => {
  assert.equal(candleBurnFraction(at(6)), 1);
  assert.equal(candleBurnFraction(at(15)), .625);
  assert.ok(Math.abs(candleBurnFraction(at(23, 59)) - .25) < .01);
});

test('la nuit, les bougies restent à un quart de leur hauteur jusqu’à 6 h', () => {
  assert.equal(candleBurnFraction(at(3)), .25);
  assert.equal(candleBurnFraction(at(0)), .25);
  assert.equal(candleBurnFraction(at(5, 59)), .25);
  assert.ok(candleBurnFraction(at(12)) > candleBurnFraction(at(18)));
});
