import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMPONENT_FAMILIES, validateComponentModel, resolveComponent, COMPONENT_PRESETS } from '../src/component-models.js';

const NEW_CANDLES = ['cierges', 'warmers', 'lantern', 'threearm'];
const NEW_LOGS = ['birch', 'yulelog', 'split', 'driftwood'];

test('les nouveaux modèles de bougies et de bûches sont des choix valides', () => {
  for (const id of NEW_CANDLES) assert.ok(Object.hasOwn(COMPONENT_FAMILIES.candleModel.presets, id), `candleModel.${id}`);
  for (const id of NEW_LOGS) assert.ok(Object.hasOwn(COMPONENT_FAMILIES.logModel.presets, id), `logModel.${id}`);
  for (const id of NEW_CANDLES) assert.equal(resolveComponent('candleModel', id).id, id);
  for (const id of NEW_LOGS) assert.equal(resolveComponent('logModel', id).id, id);
});

test('chaque nouveau choix est une base intégrée valide pour un modèle personnalisé', () => {
  const data = validateComponentModel('candleModel', { id: 'mon-cierge', name: { fr: 'Mon cierge' }, base: 'cierges', params: { count: 4 } });
  assert.equal(data.base, 'cierges');
  const log = validateComponentModel('logModel', { id: 'mon-bouleau', name: { fr: 'Mon bouleau' }, base: 'birch' });
  assert.equal(log.base, 'birch');
});

test('les paramètres existants des bougies et des bûches restent acceptés', () => {
  assert.doesNotThrow(() => validateComponentModel('logModel', { id: 'bois-test', name: { fr: 'Bois' }, base: 'yulelog',
    params: { count: 1, length: 1.2, thickness: 1.5, barkTint: '#c0a080', embers: 1.5 } }));
  assert.doesNotThrow(() => validateComponentModel('candleModel', { id: 'cire-test', name: { fr: 'Cire' }, base: 'lantern',
    params: { count: 3, heightMin: 1, heightMax: 1.4, waxColor: '#ffeedd', flameIntensity: 1, drips: true } }));
});

test('les choix de bougies et de bûches restent uniques et sans doublon', () => {
  for (const family of ['candleModel', 'logModel']) {
    const ids = COMPONENT_PRESETS[family].map(preset => preset.id);
    assert.equal(new Set(ids).size, ids.length, family);
  }
});
