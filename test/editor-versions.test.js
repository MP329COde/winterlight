import test from 'node:test';
import assert from 'node:assert/strict';
import { isNewVersion, overflow } from '../src/editor/versions.js';

test('une version identique à la dernière n’est pas répétée', () => {
  assert.ok(isNewVersion([], 'a'));
  assert.ok(!isNewVersion([{ doc: 'a' }], 'a'));
  assert.ok(isNewVersion([{ doc: 'a' }, { doc: 'b' }], 'a'));
});

test('les plus anciennes versions partent, sauf l’état d’origine', () => {
  const list = [1, 2, 3, 4, 5].map(key => ({ key }));
  assert.deepEqual(overflow(list, 5), []);
  assert.deepEqual(overflow(list, 3).map(item => item.key), [2, 3]);
});
