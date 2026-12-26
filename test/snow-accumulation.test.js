import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SNOW_ACCUMULATION_SECONDS, SNOW_BASE_DEPTH, snowAccumulationProgress, snowThickness,
  snowStyleLook, snowDepthUniforms, setSnowDepth, snowCoverFraction, snowCoverUniforms
} from '../src/snow-accumulation.js';
import { validateSettings, defaults } from '../src/settings.js';

test('sans accumulation, la scène garde son manteau complet', () => {
  for (const t of [0, 10, 5000]) assert.equal(snowAccumulationProgress(t, 'off'), 1);
});

test('chaque mode part d une base fine, jamais de sol nu', () => {
  for (const mode of ['slow', 'normal', 'fast']) {
    assert.equal(snowAccumulationProgress(0, mode), SNOW_BASE_DEPTH);
    assert.ok(SNOW_BASE_DEPTH > 0 && SNOW_BASE_DEPTH < 1);
  }
});

test('durées : 30 min, 10 min, 3 min selon le mode', () => {
  assert.deepEqual(SNOW_ACCUMULATION_SECONDS, { slow: 1800, normal: 600, fast: 180 });
  assert.equal(snowAccumulationProgress(180, 'fast'), 1);
  assert.equal(snowAccumulationProgress(600, 'normal'), 1);
  assert.equal(snowAccumulationProgress(1800, 'slow'), 1);
  assert.ok(snowAccumulationProgress(600, 'slow') < 1);
});

test('la progression est croissante, bornée, et stable après la durée', () => {
  for (const mode of ['slow', 'normal', 'fast']) {
    let previous = -1;
    for (let t = 0; t <= 2 * SNOW_ACCUMULATION_SECONDS[mode]; t += 7) {
      const p = snowAccumulationProgress(t, mode);
      assert.ok(p >= previous, `${mode} recule à ${t} s`);
      assert.ok(p >= 0 && p <= 1);
      previous = p;
    }
    assert.equal(snowAccumulationProgress(10 * SNOW_ACCUMULATION_SECONDS[mode], mode), 1);
  }
});

test('le mode rapide est plus avancé que le lent à durée égale', () => {
  assert.ok(snowAccumulationProgress(60, 'fast') > snowAccumulationProgress(60, 'slow'));
});

test('temps invalides ou négatifs sont ramenés à la base', () => {
  assert.equal(snowAccumulationProgress(-50, 'fast'), SNOW_BASE_DEPTH);
  assert.equal(snowAccumulationProgress(NaN, 'normal'), SNOW_BASE_DEPTH);
});

test('épaisseur : progression × épaisseur finale, bornée', () => {
  assert.equal(snowThickness(1, 1), 1);
  assert.equal(snowThickness(.5, 2), 1);
  assert.equal(snowThickness(1.5, 1), 1);
  assert.equal(snowThickness(-1, 2), 0);
});

test('setSnowDepth écrit les uniforms partagés ; le débogage remplace la progression', () => {
  assert.equal(setSnowDepth(0, 'fast', 2), SNOW_BASE_DEPTH);
  assert.equal(snowDepthUniforms.snowDepth.value, SNOW_BASE_DEPTH);
  assert.equal(snowDepthUniforms.snowThickness.value, SNOW_BASE_DEPTH * 2);
  assert.equal(setSnowDepth(0, 'fast', 1, .5), .5);
  assert.equal(snowDepthUniforms.snowDepth.value, .5);
  setSnowDepth(0, 'off', 1);
});

test('styles de flocons : fluffy neutre, style inconnu ramené à fluffy', () => {
  assert.deepEqual(snowStyleLook('fluffy'), { size: 1, density: 1, speed: 1, sway: 1, drift: 1 });
  assert.equal(snowStyleLook('nope'), snowStyleLook('fluffy'));
  assert.ok(snowStyleLook('blizzard').density > 1);
  assert.ok(snowStyleLook('fine').size < 1);
});

test('validation des réglages neige', () => {
  assert.equal(defaults.snowAccumulation, 'off');
  assert.equal(defaults.snowStyle, 'fluffy');
  assert.equal(defaults.snowDepthMax, 1);
  const valid = validateSettings({ snowAccumulation: 'fast', snowStyle: 'blizzard', snowDepthMax: 1.5 });
  assert.equal(valid.snowAccumulation, 'fast');
  assert.equal(valid.snowStyle, 'blizzard');
  assert.equal(valid.snowDepthMax, 1.5);
  const invalid = validateSettings({ snowAccumulation: 'instantane', snowStyle: 'x', snowDepthMax: 9 });
  assert.equal(invalid.snowAccumulation, 'off');
  assert.equal(invalid.snowStyle, 'fluffy');
  assert.equal(invalid.snowDepthMax, 2);
});

test('relèvement du sol : nul à l épaisseur de référence, environ .35 m au minimum, croissant au-delà', async () => {
  const { SNOW_RISE, snowRise } = await import('../src/snow-accumulation.js');
  assert.equal(snowRise(1), 0);
  assert.ok(Math.abs(snowRise(SNOW_BASE_DEPTH) + .35) < .01);
  assert.ok(snowRise(2) > .39);
  assert.equal(SNOW_RISE, .4);
});

test('couverture : 0 nue, 1 pleine, croissante, lissée (moitié à mi-chemin)', () => {
  assert.equal(snowCoverFraction(0), 0);
  assert.equal(snowCoverFraction(1), 1);
  assert.equal(snowCoverFraction(.5), .5);
  assert.equal(snowCoverFraction(-3), 0);
  assert.equal(snowCoverFraction(7), 1);
  assert.equal(snowCoverFraction(NaN), 0);
  let previous = -1;
  for (let p = 0; p <= 1.0001; p += .02) {
    const c = snowCoverFraction(p);
    assert.ok(c >= previous && c >= 0 && c <= 1, `couverture non monotone à ${p}`);
    previous = c;
  }
  assert.ok(snowCoverFraction(.25) < .25, 'la neige se tasse : couverture sous la progression en début de course');
});

test('setSnowDepth met aussi à jour la couverture partagée ; hors accumulation elle reste pleine', () => {
  setSnowDepth(0, 'fast', 1, 0);
  assert.equal(snowCoverUniforms.snowCoverage.value, 0);
  setSnowDepth(0, 'fast', 1, 1);
  assert.equal(snowCoverUniforms.snowCoverage.value, 1);
  setSnowDepth(0, 'off', 1);
  assert.equal(snowCoverUniforms.snowCoverage.value, 1);
  setSnowDepth(0, 'fast', 1, .5);
  assert.equal(snowCoverUniforms.snowCoverage.value, snowCoverFraction(.5));
  setSnowDepth(0, 'off', 1);
});

test('fonte : part du manteau complet, s’amincit sans jamais disparaître, et mouille la neige', async () => {
  const { SNOW_THAW_SECONDS, SNOW_THAW_DEPTH, snowWetUniforms } = await import('../src/snow-accumulation.js');
  assert.equal(snowAccumulationProgress(0, 'thaw'), 1);
  assert.ok(Math.abs(snowAccumulationProgress(10 * SNOW_THAW_SECONDS, 'thaw') - SNOW_THAW_DEPTH) < 1e-9);
  assert.ok(snowAccumulationProgress(300, 'thaw') < snowAccumulationProgress(100, 'thaw'));
  setSnowDepth(SNOW_THAW_SECONDS, 'thaw');
  assert.equal(snowWetUniforms.snowWet.value, 1);
  setSnowDepth(0, 'off');
  assert.equal(snowWetUniforms.snowWet.value, 0);
});
