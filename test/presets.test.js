import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, validateSettings } from '../src/settings.js';
import { capturePreset, applyPreset, loadPresets, savePresets, exportPreset, importPreset, PRESET_STORAGE_KEY, PRESET_LIMIT } from '../src/presets.js';

const memoryStorage = () => {
  const data = new Map();
  return { getItem: key => (data.has(key) ? data.get(key) : null), setItem: (key, value) => data.set(key, String(value)), data };
};

test('capture exclut la scène et les réglages non visuels', () => {
  const settings = { ...validateSettings(defaults), scene: 'cabin', theme: 'snowlight', fps: 60, fogDensity: .08 };
  const preset = capturePreset('  Brouillard doux  ', settings);
  assert.equal(preset.name, 'Brouillard doux');
  assert.equal(typeof preset.created, 'number');
  assert.ok(!('scene' in preset.values));
  assert.ok(!('theme' in preset.values));
  assert.ok(!('fps' in preset.values));
  assert.equal(preset.values.fogDensity, .08);
});

test('un nom vide ou trop long est corrigé', () => {
  assert.equal(capturePreset('   ', defaults).name, 'Préréglage');
  assert.equal(capturePreset('x'.repeat(80), defaults).name.length, 40);
});

test('apply garde la scène, la langue et les écrans de la configuration courante', () => {
  const current = { ...validateSettings(defaults), scene: 'cabin', language: 'de', wallpaperScenes: { a: 'cabin' }, fogDensity: .01 };
  const preset = { name: 'Test', created: 0, values: { fogDensity: .05, scene: 'forest', wallpaperScenes: {}, theme: 'snowlight' } };
  const next = applyPreset(current, preset);
  assert.equal(next.scene, 'cabin');
  assert.equal(next.language, 'de');
  assert.deepEqual(next.wallpaperScenes, { a: 'cabin' });
  assert.equal(next.fogDensity, .05);
  assert.equal(next.profile, 'custom');
});

test('import rejette un mauvais format', () => {
  assert.throws(() => importPreset(JSON.stringify({ format: 'autre', version: 1, preset: { values: {} } })), /Format de préréglage/);
  assert.throws(() => importPreset(JSON.stringify({ format: 'winterlight-preset', version: 2, preset: { values: {} } })), /Format de préréglage/);
  assert.throws(() => importPreset(JSON.stringify({ format: 'winterlight-preset', version: 1, preset: { values: [] } })), /Format de préréglage/);
  assert.throws(() => importPreset('[]'), /Format de préréglage/);
});

test('export puis import restitue le préréglage', () => {
  const preset = capturePreset('Aller-retour', { ...validateSettings(defaults), fogDensity: .07, bogusKey: 1 });
  const text = exportPreset(preset);
  assert.match(text, /\n {2}"format"/);
  const back = importPreset(text);
  assert.equal(back.name, 'Aller-retour');
  assert.equal(back.values.fogDensity, .07);
  assert.ok(!('bogusKey' in back.values));
  assert.deepEqual(back.values, preset.values);
});

test('import ignore les clés inconnues et les contenus propres à l’installation', () => {
  const text = JSON.stringify({ format: 'winterlight-preset', version: 1, preset: { name: 'X', values: { fogDensity: .03, unknown: 2, scene: 'cabin' } } });
  const back = importPreset(text);
  assert.deepEqual(Object.keys(back.values), ['fogDensity']);
});

test('load et save passent par le stockage et restent silencieux en cas d’erreur', () => {
  const storage = memoryStorage();
  assert.deepEqual(loadPresets(storage), []);
  const list = [capturePreset('Un', defaults), capturePreset('Deux', defaults)];
  assert.equal(savePresets(list, storage), true);
  assert.ok(storage.data.has(PRESET_STORAGE_KEY));
  assert.deepEqual(loadPresets(storage).map(p => p.name), ['Un', 'Deux']);

  storage.setItem(PRESET_STORAGE_KEY, 'pas du json');
  assert.deepEqual(loadPresets(storage), []);

  const broken = { getItem() { throw new Error('bloqué'); }, setItem() { throw new Error('plein'); } };
  assert.deepEqual(loadPresets(broken), []);
  assert.equal(savePresets(list, broken), false);
});

test('save limite la liste à 30 préréglages', () => {
  const storage = memoryStorage();
  const many = Array.from({ length: PRESET_LIMIT + 5 }, (_, i) => capturePreset(`P${i}`, defaults));
  savePresets(many, storage);
  assert.equal(loadPresets(storage).length, PRESET_LIMIT);
});
