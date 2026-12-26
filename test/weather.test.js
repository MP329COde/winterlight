import test from 'node:test';
import assert from 'node:assert/strict';
import { WEATHER_DEFAULTS, programAt, sanitizeProgram, sanitizeSceneWeather, spreadAcross } from '../src/weather.js';
import { setSnowDepth, snowDepthUniforms } from '../src/snow-accumulation.js';
import { startupDecision } from '../src/startup.js';
import { visualKey } from '../src/photo-bake.js';
import { defaults, validateSettings } from '../src/settings.js';
import { sceneData } from '../src/scene-registry.js';

test('le programme glisse d’une étape à la suivante et boucle sans saut', () => {
  const program = sanitizeProgram([{ seconds: 10, snowAmount: 0 }, { seconds: 10, snowAmount: 2, wind: 9 }, { rien: 1 }]);
  assert.deepEqual(program[1], { seconds: 10, snowAmount: 2, wind: 1 });
  assert.equal(programAt(program, 5, { wind: 0 }).snowAmount, 1);
  assert.equal(programAt(program, 19.999, { wind: 0 }).snowAmount.toFixed(2), '0.00');
  assert.equal(programAt(program, 25, { wind: 0 }).snowAmount, 1);
  assert.equal(programAt(program, 25, { wind: 0 }, false).snowAmount, 2);
  assert.deepEqual(programAt([], 5), {});
});

test('la répartition pousse les flocons vers les côtés sans déplacer les bords ni se croiser', () => {
  assert.equal(spreadAcross(.25, 0), .25);
  assert.ok(spreadAcross(.25, 1) < .25 && spreadAcross(.75, 1) > .75);
  assert.ok(Math.abs(spreadAcross(0, 1)) < 1e-9 && Math.abs(spreadAcross(1, 1) - 1) < 1e-9);
  for (const edges of [-1, 1]) for (let u = .01, last = spreadAcross(0, edges); u <= 1; u += .01) { const next = spreadAcross(u, edges); assert.ok(next >= last); last = next; }
});

test('la couche permanente résiste à la fonte et au début de l’accumulation', () => {
  setSnowDepth(100000, 'thaw', 1, -1, .8);
  assert.equal(snowDepthUniforms.snowThickness.value, .8);
  setSnowDepth(0, 'slow', .5, -1, 1.2);
  assert.equal(snowDepthUniforms.snowThickness.value, 1.2);
  setSnowDepth(0, 'off', 1);
});

test('une météo par défaut garde la clé des boucles précalculées', () => {
  const base = validateSettings({ ...defaults, scene: 'forest' });
  const without = Object.fromEntries(Object.entries(base).filter(([key]) => !(key in WEATHER_DEFAULTS)));
  assert.equal(visualKey(base), visualKey(without));
  assert.notEqual(visualKey(validateSettings({ ...base, snowPermanent: 1 })), visualKey(base));
});

test('les intérieurs déclarent où la neige tombe, hors de la pièce', () => {
  for (const id of ['chalet-verriere-lac', 'salon-panoramique-noel', 'chalet-de-noel-photo']) {
    const { snowArea, shelter } = sceneData(id).weather;
    assert.ok(snowArea.maxZ <= shelter.minZ || snowArea.maxX <= shelter.minX, id);
  }
  assert.equal(sanitizeSceneWeather({ snowArea: { minX: 1, maxX: 0, minZ: 0, maxZ: 1, top: 3 } }), null);
});

test('démarrage : on demande sur un appareil faible ou après un plantage', () => {
  assert.equal(startupDecision({ tier: 'weak' }).ask, true);
  assert.equal(startupDecision({ tier: 'capable' }).ask, false);
  assert.equal(startupDecision({ tier: 'weak', choice: 'light' }).ask, false);
  assert.equal(startupDecision({ tier: 'capable', failures: 1, choice: 'full' }).ask, true);
  assert.equal(startupDecision({ tier: 'weak', failures: 2, choice: 'video' }).ask, false);
});
