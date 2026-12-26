// Tests de la garde de démarrage (node --test test/boot-guard.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBootGuard } from '../src/boot-guard.js';

// Stockage en mémoire conforme à l'API localStorage.
function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    data,
  };
}

test('cas normal : begin puis succeed ne laisse aucun échec', () => {
  const s = memoryStorage();
  const g = createBootGuard(s);
  assert.equal(g.failures(), 0);
  g.begin();
  assert.equal(g.failures(), 1);
  g.succeed();
  assert.equal(g.failures(), 0);
  assert.equal(s.data.size, 0);
});

test('plantage répété : begin sans succeed s’accumule', () => {
  const s = memoryStorage();
  const g = createBootGuard(s);
  g.begin();
  g.begin();
  g.begin();
  assert.equal(createBootGuard(s).failures(), 3);
});

test('valeur illisible : compte à zéro', () => {
  const s = memoryStorage();
  s.setItem('winterlight.boot.v1', 'abc');
  assert.equal(createBootGuard(s).failures(), 0);
  s.setItem('winterlight.boot.v1', '-2');
  assert.equal(createBootGuard(s).failures(), 0);
});

test('storage null : jamais d’exception', () => {
  const g = createBootGuard(null);
  assert.equal(g.failures(), 0);
  assert.doesNotThrow(() => g.begin());
  assert.doesNotThrow(() => g.succeed());
  assert.equal(g.failures(), 0);
});

test('storage qui lève : jamais d’exception', () => {
  const boom = () => {
    throw new Error('quota');
  };
  const g = createBootGuard({ getItem: boom, setItem: boom, removeItem: boom });
  assert.equal(g.failures(), 0);
  assert.doesNotThrow(() => g.begin());
  assert.doesNotThrow(() => g.succeed());
});
