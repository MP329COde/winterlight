import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSettings, defaults } from '../src/settings.js';

test('le réglage lamps est un booléen, allumé par défaut', () => {
  assert.equal(defaults.lamps, true);
  assert.equal(validateSettings({}).lamps, true);
});

test('lamps accepte false et garde true', () => {
  assert.equal(validateSettings({ lamps: false }).lamps, false);
  assert.equal(validateSettings({ lamps: true }).lamps, true);
});

test('une valeur non booléenne revient au défaut', () => {
  for (const bad of ['off', 0, 1, null, 'false']) {
    assert.equal(validateSettings({ lamps: bad }).lamps, true, String(bad));
  }
});

test('lamps est indépendant de lights (guirlandes)', () => {
  const s = validateSettings({ lamps: false, lights: true });
  assert.equal(s.lamps, false);
  assert.equal(s.lights, true);
});
