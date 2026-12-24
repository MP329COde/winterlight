import test from 'node:test';
import assert from 'node:assert/strict';
import { readAll, loopVersion, canKeepLoops, indexWithFallback, keptUrl } from '../src/loop-cache.js';
import { loopSettings } from '../src/photo-store.js';
import { moveFocus, sceneValue, totalSize } from '../src/loop-geometry.js';
import { visualKey } from '../src/photo-bake.js';
import { defaults, profiles, validateSettings } from '../src/settings.js';

test('les profils légers lisent la boucle livrée ; un halo coupé à la main reste une personnalisation', () => {
  const base = validateSettings({ ...defaults, scene: 'tree' });
  for (const profile of ['tv', 'economy', 'minimal']) assert.equal(visualKey(loopSettings(validateSettings({ ...base, profile, ...profiles[profile] }))), visualKey(base), profile);
  assert.notEqual(visualKey(loopSettings(validateSettings({ ...base, profile: 'custom', bloom: false }))), visualKey(base));
});

test('un téléchargement incomplet ou refusé échoue', async () => {
  const body = new Uint8Array(10), seen = [];
  assert.equal((await readAll(new Response(body), 10, n => seen.push(n))).size, 10);
  assert.equal(seen.at(-1), 10);
  await assert.rejects(readAll(new Response(body), 12), /incomplet/);
  await assert.rejects(readAll(new Response('', { status: 404 }), 0), /404/);
});

test('une boucle recalculée change de version ; sans Cache Storage, tout passe par le réseau', async () => {
  assert.notEqual(loopVersion({ visualKey: 'tree-1', bytes: 5 }), loopVersion({ visualKey: 'tree-1', bytes: 6 }));
  assert.equal(canKeepLoops({}), false);
  assert.equal(canKeepLoops({ caches: {}, __TAURI_INTERNALS__: {} }), false);
  assert.equal(await keptUrl({ dir: 'tree', visualKey: 'x' }, 'loop.mp4'), null);
  assert.deepEqual(await indexWithFallback(async () => ({ entries: [] })), { entries: [] });
  assert.equal(await indexWithFallback(async () => { throw new Error('hors ligne'); }), null);
});

test('panneau : valeur de scène, taille totale, flèches de la télécommande', () => {
  assert.equal(sceneValue({ scene: 'photo', settings: { photoIndex: 3 } }), 'photo:3');
  assert.equal(sceneValue({ scene: 'tree' }), 'tree');
  assert.equal(totalSize([{ bytes: 2 }, {}, { bytes: 3 }]), 5);
  const at = (left, top) => ({ left, top, width: 100, height: 40 }), grid = [at(0, 0), at(200, 0), at(0, 100), at(200, 100)];
  assert.deepEqual(['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].map(key => moveFocus(grid, 0, key)), [1, 2, 0, 0]);
  assert.equal(moveFocus(grid, 3, 'ArrowUp'), 1);
});
