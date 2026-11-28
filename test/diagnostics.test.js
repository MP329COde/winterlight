import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Diagnostics } from '../src/diagnostics.js';

test('le journal est borné, validé, persistant et effaçable', () => {
  let saved = JSON.stringify([
    { time: '2026-01-01T00:00:00.000Z', code: 'startup', level: 'info', filename: 'secret' },
    { time: 'bad', code: 'startup', level: 'info' },
    { time: '2026-01-01T00:00:00.000Z', code: 'unknown', level: 'error' }
  ]);
  const storage = {
    getItem: () => saved,
    setItem: (_, value) => { saved = value; },
    removeItem: () => { saved = null; }
  };
  const journal = new Diagnostics(storage);
  assert.deepEqual(journal.events, [{ time: '2026-01-01T00:00:00.000Z', code: 'startup', level: 'info' }]);
  journal.record('unknown');
  for (let i=0; i<105; i++) journal.record('scene-changed');
  assert.equal(journal.events.length, 100);
  assert.equal(new Diagnostics(storage).events.length, 100);
  assert.equal(JSON.parse(journal.export()).format, 'winterlight-diagnostics');
  assert.equal(journal.clear(), true);
  assert.deepEqual(new Diagnostics(storage).events, []);
});

test('le journal reste utilisable quand le stockage est indisponible', () => {
  const journal = new Diagnostics(null);
  journal.record('render-start-failed');
  assert.equal(journal.events[0].level, 'error');
  assert.equal(journal.clear(), false);
  assert.deepEqual(journal.events, []);
});
