import test from 'node:test';
import assert from 'node:assert/strict';
import { History } from '../src/editor/state.js';
import { historyFor, readHistory, writeHistory } from '../src/editor/history-keep.js';

const memory = () => { const map = new Map(); return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key), key: i => [...map.keys()][i], get length() { return map.size; } }; };

test('les retouches rapprochées d’un même réglage ne font qu’une étape', () => {
  const history = new History();
  history.record('a', 'taille', 0); history.record('b', 'taille', 500); history.record('c', 'couleur', 600);
  assert.deepEqual(history.undoStack, ['a', 'c']);
  assert.equal(history.undo('d'), 'c');
  history.record('e', 'couleur', 700);
  assert.deepEqual([history.undoStack, history.redoStack], [['a', 'e'], []]);
});

test('l’historique est retrouvé s’il correspond à ce qui s’ouvre', () => {
  const storage = memory(), history = new History();
  history.record('avant');
  writeHistory('scene.a', history, 'maintenant', storage);
  assert.equal(readHistory('scene.a', storage).present, 'maintenant');
  assert.equal(historyFor('scene.a', 'maintenant', storage).undo('maintenant'), 'avant');
  assert.equal(historyFor('scene.a', 'autre', storage).canUndo, false);
  for (let i = 0; i < 20; i++) writeHistory(`scene.${i}`, history, 'x', storage);
  assert.ok(storage.length <= 12);
});
