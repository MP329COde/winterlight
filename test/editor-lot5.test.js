import test from 'node:test';
import assert from 'node:assert/strict';
import { autoLight, imageStats } from '../src/editor/photo-math.js';
import { WEATHER_PRESETS, weatherMix } from '../src/editor/weather-mix.js';
import { budgetLevel, lighterPreset, recommendedPreset } from '../src/editor/performance-budget.js';
import { createSceneData, validateSceneData } from '../src/scene-data.js';

test('chaque préréglage météo est accepté par la scène', () => {
  for (const preset of Object.values(WEATHER_PRESETS)) {
    const doc = createSceneData({ id: 'essai', base: 'empty' });
    doc.settings = { ...preset.values };
    assert.deepEqual(validateSceneData(doc).settings, preset.values);
  }
});

test('du redoux à la tempête, les intensités vont ensemble', () => {
  assert.equal(weatherMix(1).wind, .85);
  assert.equal(weatherMix(1, -1).wind, -.85);
  assert.equal(weatherMix(0).snowAmount, 1);
  assert.equal(weatherMix(-1).snow, false);
  assert.ok(weatherMix(.5).snowAmount > 1 && weatherMix(.5).snowAmount < 2.6);
});

test('la lumière va vers la photo : plus claire et plus chaude', () => {
  const photo = imageStats([200, 150, 100, 255]), render = imageStats([60, 60, 90, 255]);
  const next = autoLight(photo, render, { exposure: 1, roomLightTint: 0 });
  assert.ok(next.exposure > 1 && next.exposure <= 2.5);
  assert.ok(next.roomLightTint > 0 && next.roomLightTint <= 1);
});

test('budget : conseil selon la machine et cran plus léger', () => {
  assert.equal(recommendedPreset({ gpu: 'SwiftShader' }), 'eco');
  assert.equal(recommendedPreset({ gpu: 'Apple M2', cores: 8, memory: 8 }), 'high');
  assert.equal(lighterPreset('ultra'), 'high');
  assert.equal(lighterPreset('eco'), null);
  assert.equal(budgetLevel(58, 60), 'good');
  assert.equal(budgetLevel(12, 60), 'bad');
});
