import test from 'node:test';
import assert from 'node:assert/strict';
import { readAll, storeStream, keepLoop, loopVersion, canKeepLoops, indexWithFallback, keptUrl } from '../src/loop-cache.js';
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

test('le fichier est écrit au fil de l’eau ; incomplet, il n’est pas enregistré', async () => {
  const saved = [];
  const store = { async put(key, response) { saved.push([key, (await response.arrayBuffer()).byteLength]); } };
  await storeStream(store, 'ok', new Response(new Uint8Array(10)), 10);
  assert.deepEqual(saved, [['ok', 10]]);
  await assert.rejects(storeStream(store, 'court', new Response(new Uint8Array(10)), 12), /incomplet/);
  assert.equal(saved.length, 1);
});

test('une coupure est réessayée ; un fichier absent ne l’est pas', async () => {
  const body = entry => ({ 'manifest.json': JSON.stringify({ key: entry.visualKey }) });
  const entry = { dir: 'tree', visualKey: 'tree-1', bytes: 4 }, stored = new Map();
  const store = { async put(key, response) { stored.set(key, await response.text()); }, async keys() { return []; }, async delete() {} };
  const original = { caches: globalThis.caches, fetch: globalThis.fetch };
  let calls = 0;
  globalThis.caches = { open: async () => store };
  globalThis.fetch = async url => {
    if (++calls === 1) throw new TypeError('réseau coupé');
    return new Response(body(entry)[url.split('/').pop()] ?? 'abcd');
  };
  try {
    await keepLoop(entry, { pause: async () => {} });
    assert.equal(stored.size, 3);
    calls = 1;
    globalThis.fetch = async () => { calls++; return new Response('', { status: 404 }); };
    await assert.rejects(keepLoop(entry, { pause: async () => {} }), /404/);
    assert.equal(calls, 2);
  } finally { Object.assign(globalThis, original); }
});
