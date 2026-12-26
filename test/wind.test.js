import test from 'node:test';
import assert from 'node:assert/strict';
import { TRAVEL_WRAP, advanceTravel, WIND_LIMIT, followWind, windAt } from '../src/wind.js';

const samples = base => Array.from({ length: 6000 }, (_, i) => windAt(i / 20, base));

test('sans vent réglé, l’air reste immobile', () => {
  assert.ok(samples(0).every(value => value === 0));
});

test('le vent garde sa direction, souffle en rafales et reste borné', () => {
  const values = samples(.6);
  assert.ok(values.every(value => value > 0 && value <= WIND_LIMIT));
  assert.ok(Math.max(...values) > Math.min(...values) * 2);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  assert.ok(mean > .4 && mean < .8, `moyenne ${mean}`);
  assert.deepEqual(samples(-.6), values.map(value => -value));
});

test('le vent évolue sans à-coup d’une image à l’autre', () => {
  for (let t = 0; t < 120; t += 1 / 60) assert.ok(Math.abs(windAt(t + 1 / 60, 1) - windAt(t, 1)) < .08);
});

test('l’inertie ne dépend pas de la fréquence d’affichage', () => {
  let slow = 0, fast = 0;
  for (let i = 0; i < 30; i++) slow = followWind(slow, 1, 1 / 30);
  for (let i = 0; i < 144; i++) fast = followWind(fast, 1, 1 / 144);
  assert.ok(Math.abs(slow - fast) < 1e-9);
});

test('le chemin du vent avance sans à-coup quand la rafale change', () => {
  let travel = 900;
  for (const gust of [.2, .9, -.4, 0]) {
    const next = advanceTravel(travel, gust, 1 / 60);
    assert.ok(Math.abs(next - travel) < .05);
    travel = next;
  }
  assert.equal(advanceTravel(5, 0, 1), 5);
  assert.ok(Math.abs(advanceTravel(TRAVEL_WRAP - .1, 1, 1)) < 2);
});
