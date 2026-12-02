import test from 'node:test';
import assert from 'node:assert/strict';
import { isTvUrl, createIdleTimer, nextScene, IDLE_MS, AUTO_ROTATE_MS } from '../src/tv-mode.js';

test('le mode télé se détecte depuis #tv ou ?tv=1, et ?tv=0 le désactive', () => {
  assert.equal(isTvUrl('', '#tv'), true);
  assert.equal(isTvUrl('?tv=1', ''), true);
  assert.equal(isTvUrl('?lang=fr&tv=1', '#accueil'), true);
  assert.equal(isTvUrl('?tv=0', ''), false);
  assert.equal(isTvUrl('', '#performances'), false);
  assert.equal(isTvUrl('', ''), false);
});

test('la minuterie d’inactivité se cache après le délai et se réveille au mouvement', () => {
  const calls = [];
  let pending = null;
  const timers = {
    setTimeout: (fn, ms) => { calls.push(ms); pending = fn; return 1; },
    clearTimeout: () => { pending = null; }
  };
  let hidden = 0;
  const timer = createIdleTimer(IDLE_MS, () => { hidden++; }, timers);
  assert.equal(timer.wake(), false, 'premier réveil : pas encore inactif');
  assert.deepEqual(calls, [4000]);
  pending();
  assert.equal(hidden, 1);
  assert.equal(timer.idle, true);
  assert.equal(timer.wake(), true, 'un mouvement après inactivité le signale');
  assert.equal(timer.idle, false);
  timer.dispose();
  assert.equal(pending, null);
});

test('la rotation des scènes boucle dans les deux sens', () => {
  const list = ['fireplace', 'forest', 'photo:0'];
  assert.equal(nextScene(list, 'fireplace', 1), 'forest');
  assert.equal(nextScene(list, 'photo:0', 1), 'fireplace');
  assert.equal(nextScene(list, 'fireplace', -1), 'photo:0');
  assert.equal(nextScene(list, 'inconnue', 1), 'fireplace');
  assert.equal(nextScene([], 'x', 1), 'x');
  assert.equal(AUTO_ROTATE_MS, 60000);
});
