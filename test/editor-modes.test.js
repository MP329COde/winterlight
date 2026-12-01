import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EDITOR_MODES, DEFAULT_EDITOR_MODE, EDITOR_MODE_KEY, normalizeEditorMode, visibleLevels, isLevelVisible, readEditorMode, writeEditorMode } from '../src/editor/modes.js';

test('les trois modes et le mode par défaut Simple', () => {
  assert.deepEqual(EDITOR_MODES, ['simple', 'advanced', 'expert']);
  assert.equal(DEFAULT_EDITOR_MODE, 'simple');
  assert.equal(EDITOR_MODE_KEY, 'winterlight.editor.mode');
});

test('normalisation : valeur inconnue ou absente retombe sur Simple', () => {
  assert.equal(normalizeEditorMode('expert'), 'expert');
  assert.equal(normalizeEditorMode('advanced'), 'advanced');
  assert.equal(normalizeEditorMode('EXPERT'), 'simple');
  assert.equal(normalizeEditorMode(''), 'simple');
  assert.equal(normalizeEditorMode(null), 'simple');
  assert.equal(normalizeEditorMode(undefined), 'simple');
});

test('niveaux visibles : chaque mode inclut les niveaux inférieurs', () => {
  assert.deepEqual(visibleLevels('simple'), ['simple']);
  assert.deepEqual(visibleLevels('advanced'), ['simple', 'advanced']);
  assert.deepEqual(visibleLevels('expert'), ['simple', 'advanced', 'expert']);
  assert.deepEqual(visibleLevels('n’importe quoi'), ['simple']);
});

test('isLevelVisible : un niveau supérieur reste masqué dans les modes inférieurs', () => {
  assert.equal(isLevelVisible('simple', 'simple'), true);
  assert.equal(isLevelVisible('advanced', 'simple'), false);
  assert.equal(isLevelVisible('expert', 'advanced'), false);
  assert.equal(isLevelVisible('advanced', 'advanced'), true);
  assert.equal(isLevelVisible('expert', 'expert'), true);
  assert.equal(isLevelVisible('basic', 'expert'), false);
});

test('lecture et écriture du mode dans le stockage, tolérantes aux pannes', () => {
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  assert.equal(readEditorMode(storage), 'simple');
  assert.equal(writeEditorMode(storage, 'expert'), true);
  assert.equal(store.get('winterlight.editor.mode'), 'expert');
  assert.equal(readEditorMode(storage), 'expert');
  store.set('winterlight.editor.mode', 'abc');
  assert.equal(readEditorMode(storage), 'simple');
  const broken = { getItem() { throw new Error('bloqué'); }, setItem() { throw new Error('plein'); } };
  assert.equal(readEditorMode(broken), 'simple');
  assert.equal(writeEditorMode(broken, 'advanced'), false);
  assert.equal(readEditorMode(undefined), 'simple');
});
