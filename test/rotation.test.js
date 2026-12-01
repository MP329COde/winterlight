import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextRotation, rotationPick, rotationPool } from '../src/rotation.js';

test('rotation : coupée ou trop peu de favoris → aucun changement', () => {
  assert.equal(rotationPick(['fireplace', 'forest'], 'off'), null);
  assert.equal(rotationPick(['fireplace'], 'hourly'), null);
  assert.equal(rotationPick([], 'daily'), null);
});

test('rotation : stable dans la période, parcourt tous les favoris', () => {
  const favorites = ['fireplace', 'forest', 'night'];
  const base = new Date(2026, 11, 24, 10, 5);
  const a = rotationPick(favorites, 'hourly', base);
  assert.deepEqual(rotationPick(favorites, 'hourly', new Date(2026, 11, 24, 10, 55)), a);
  const seen = new Set();
  for (let h = 0; h < 72; h++) seen.add(rotationPick(favorites, 'hourly', new Date(2026, 11, 20, h)).scene);
  assert.deepEqual([...seen].sort(), [...favorites].sort());
  assert.deepEqual(rotationPick(favorites, 'daily', new Date(2026, 11, 24, 1)), rotationPick(favorites, 'daily', new Date(2026, 11, 24, 23)));
});

test('rotation : les décors favoris comptent pour leurs compositions', () => {
  assert.equal(rotationPool(['photo', 'tree'], 16).length, 17);
  assert.ok(rotationPick(['photo'], 'hourly', new Date()).photoIndex >= 0);
  const wait = nextRotation('hourly', new Date(2026, 11, 24, 10, 30));
  assert.equal(wait, 30 * 60e3);
});
