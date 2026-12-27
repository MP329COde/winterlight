import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lightningLevel } from '../src/rain.js';
import { GARLAND_DEFAULTS, garlandKey, garlandedData, styleGarland } from '../src/garland-style.js';
import { BLINKS, blinkLevel } from '../src/garland-wire.js';
import { validateSettings, defaults } from '../src/settings.js';
import { visualKey } from '../src/photo-bake.js';
import { programAt } from '../src/weather.js';

const params = { colors: 'warm', blink: 'scene', glow: 1, speed: 1, density: 9, segments: [{ blink: 'blink', density: 4 }, {}] };
const data = { elements: [{ id: 'g', type: 'stringlights', params }, { id: 'c', type: 'candle', params: {} }] };

test('éclairs : aucun à fréquence nulle, bornés et répétables sinon', () => {
  const times = Array.from({ length: 4000 }, (_, i) => i * .05);
  assert.ok(times.every(time => lightningLevel(time, 0) === 0));
  const levels = times.map(time => lightningLevel(time, 1));
  assert.ok(levels.every(level => level >= 0 && level <= 1));
  assert.ok(Math.max(...levels) > .3);
  assert.deepEqual(levels, times.map(time => lightningLevel(time, 1)));
});

test('guirlandes : sans personnalisation, les données restent les mêmes', () => {
  assert.equal(garlandedData(data, defaults), data);
  assert.equal(garlandKey(defaults), '');
});

test('guirlandes : le choix vaut pour tous les segments et ne modifie pas l’original', () => {
  const next = garlandedData(data, { ...GARLAND_DEFAULTS, garlandBlink: 'comet', garlandDensity: 2 });
  const garland = next.elements[0].params;
  assert.equal(garland.blink, 'comet');
  assert.equal(garland.density, 18);
  assert.deepEqual(garland.segments, [{ density: 8 }, {}]);
  assert.equal(next.elements[1], data.elements[1]);
  assert.equal(params.segments[0].blink, 'blink');
});

test('guirlandes : couleurs personnelles reprises du champ des couleurs', () => {
  const garland = styleGarland(params, { garlandColors: 'custom', lightCustomColors: '#FF0000, nope, #00ff00' });
  assert.deepEqual(garland.palette, ['#ff0000', '#00ff00']);
  assert.equal(garland.colors, 'custom');
});

test('nouveaux rythmes : éclat fini et positif', () => {
  for (const mode of ['flicker', 'comet', 'ripple']) {
    assert.ok(BLINKS.includes(mode));
    for (let i = 0; i < 500; i++) {
      const level = blinkLevel(mode, i * .07, i % 90, 1.3);
      assert.ok(Number.isFinite(level) && level >= 0 && level <= 1.5, `${mode} ${level}`);
    }
  }
});

test('réglages : valeurs par défaut absentes de la clé de boucle, changements pris en compte', () => {
  const base = validateSettings(defaults);
  const { rainAmount, lightning, snowSway, snowColor, garlandPreset, ...older } = base;
  assert.equal(visualKey(older), visualKey(base));
  for (const change of [{ rainAmount: 1 }, { snowColor: 'blue' }, { garlandBlink: 'comet' }]) {
    assert.notEqual(visualKey(validateSettings({ ...base, ...change })), visualKey(base));
  }
  assert.equal(validateSettings({ rainAmount: 99, snowColor: 'vert', garlandPreset: 'x' }).rainAmount, 2);
  assert.equal(validateSettings({ snowColor: 'vert' }).snowColor, 'white');
});

test('programme météo : la pluie et les éclairs évoluent d’une étape à l’autre', () => {
  const now = programAt([{ seconds: 10, rainAmount: 0 }, { seconds: 10, rainAmount: 2, lightning: 1 }], 5, { rainAmount: 0, lightning: 0 });
  assert.equal(now.rainAmount, 1);
  assert.equal(now.lightning, .5);
});
