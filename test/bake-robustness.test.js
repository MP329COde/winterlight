// Fiabilité du précalcul : verrou, index, contrôle des images et de la vidéo, annulation depuis
// l'éditeur, arrêt forcé dans la file, et repli de l'application sur le temps réel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acquireLock, lumaProblem, verifyVideo, writeIndex } from '../tools/bake.mjs';
import { terminate } from '../tools/bake-queue.mjs';
import { createEditorMiddleware } from '../tools/editor-server.mjs';
import { meanLuma } from '../src/photo-baker.js';
import { createManifest } from '../src/photo-bake.js';
import { findShipped, manifestMatches, probeVideo, resetShipped } from '../src/photo-store.js';

const temp = prefix => mkdtemp(join(tmpdir(), `winterlight-${prefix}-`));

test('verrou par variante : exclusif, repris s’il est orphelin', async () => {
  const out = await temp('lock');
  try {
    const lock = await acquireLock(out, 'tree');
    await assert.rejects(acquireLock(out, 'tree'), error => error.code === 'BAKE_LOCKED' && /déjà en cours/.test(error.message));
    const other = await acquireLock(out, 'cabin'); // une autre variante n'est pas bloquée
    await other.release();
    await lock.release();
    // Processus disparu : le verrou est repris.
    const dead = spawnSync(process.execPath, ['-e', 'console.log(process.pid)']).stdout.toString().trim();
    await writeFile(join(out, '.tree.lock'), JSON.stringify({ pid: Number(dead), host: (await import('node:os')).hostname(), started: 'hier' }));
    const again = await acquireLock(out, 'tree');
    await again.release();
    assert.equal(existsSync(join(out, '.tree.lock')), false);
  } finally { await rm(out, { recursive: true, force: true }); }
});

test('index : seules les boucles complètes et valides sont indexées', async () => {
  const out = await temp('index');
  try {
    const manifest = id => createManifest({ key: `${id}-k`, variant: id, scene: id, preset: 'draft', width: 64, height: 36, frames: 24, settings: {} });
    for (const id of ['tree', 'cabin', 'night']) {
      await mkdir(join(out, id), { recursive: true });
      await writeFile(join(out, id, 'manifest.json'), JSON.stringify(manifest(id)));
    }
    await writeFile(join(out, 'tree', 'loop.mp4'), 'x');
    await writeFile(join(out, 'cabin', 'loop.mp4'), 'x');
    await writeFile(join(out, 'cabin', 'manifest.json'), '{ tronqué');   // précalcul interrompu
    await mkdir(join(out, '.frames-forest'), { recursive: true });          // restes ignorés
    const entries = await writeIndex(out);
    assert.deepEqual(entries.map(entry => entry.id), ['tree']);            // night : vidéo absente
    const index = JSON.parse(await readFile(join(out, 'index.json'), 'utf8'));
    assert.equal(index.entries.length, 1);
  } finally { await rm(out, { recursive: true, force: true }); }
});

test('contrôle des images : noires, partiellement noires, manquantes', () => {
  assert.equal(lumaProblem([20, 21, 22], 3), null);
  assert.equal(lumaProblem([3, 3.2, 3.1], 3), null, 'une nuit sombre n’est pas noire');
  assert.match(lumaProblem([0, 0, .2], 3), /toutes les images sont noires/);
  assert.match(lumaProblem([30, 0, 31], 3), /1 image\(s\) noire\(s\).*image 1/);
  assert.match(lumaProblem([30, null, 31], 3), /images manquantes/);
  assert.match(lumaProblem([30], 3), /images manquantes/);
  assert.equal(meanLuma(new Uint8ClampedArray(16).fill(0)), 0);
  assert.ok(Math.abs(meanLuma(new Uint8ClampedArray(64).fill(255)) - 255) < 1e-6);
});

test('vérification de la vidéo : nombre d’images relu par décodage complet', async t => {
  const ffmpeg = (await import('ffmpeg-static')).default;
  if (!ffmpeg || !existsSync(ffmpeg)) { t.skip('ffmpeg-static absent'); return; }
  const dir = await temp('video');
  try {
    const video = join(dir, 'loop.mp4');
    const made = spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=64x36:rate=24', '-frames:v', '12',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
    assert.equal(made.status, 0, String(made.stderr));
    assert.equal(await verifyVideo(ffmpeg, video, { frames: 12, fps: 24 }), 12);
    await assert.rejects(verifyVideo(ffmpeg, video, { frames: 24, fps: 24 }), /12 image\(s\) au lieu de 24/);
    const bytes = await readFile(video);
    await writeFile(video, bytes.subarray(0, Math.floor(bytes.length / 2)));       // vidéo tronquée
    await assert.rejects(verifyVideo(ffmpeg, video, { frames: 12, fps: 24 }));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// --- Éditeur : annulation et précalculs concurrents ----------------------------------------
async function withEditor(script, run) {
  const dir = await temp('editor-bake');
  const marker = join(dir, 'terminated');
  await writeFile(join(dir, 'bake-catalog.json'), JSON.stringify({ format: 1, preset: 'draft', size: '640x360',
    variants: [{ id: 'tree', scene: 'tree', settings: {} }, { id: 'cabin', scene: 'cabin', settings: {} }] }));
  const middleware = createEditorMiddleware({ dir, bakeCommand: id => [process.execPath, '-e', script(id, marker)] });
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await run({ base, marker, middleware }); }
  finally { middleware.stop(); server.close(); await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } // un précalcul arrêté peut encore écrire un instant
}
const post = (base, path, signal) => fetch(base + path, { method: 'POST', headers: { 'X-Winterlight-Editor': '1' }, signal });
const waitFor = async (check, ms = 5000) => {
  const end = Date.now() + ms;
  while (!(await check())) { if (Date.now() > end) throw new Error('délai dépassé'); await new Promise(resolve => setTimeout(resolve, 25)); }
};

// Faux précalcul : progresse, et note dans un fichier qu'il a reçu SIGTERM (nettoyage de bake.mjs).
const slowBake = (id, marker) => `
  process.on('SIGTERM', () => { require('fs').writeFileSync(${JSON.stringify(marker)}, 'SIGTERM'); process.exit(143); });
  console.log('${id} : 10 %'); setInterval(() => {}, 1000);`;

test('éditeur : un second précalcul est refusé (409), la déconnexion arrête le précalcul', () => withEditor(slowBake, async ({ base, marker, middleware }) => {
  const controller = new AbortController();
  const response = await post(base, '/__editor/bake/tree', controller.signal);
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  let text = '';
  while (!/10 %/.test(text)) text += new TextDecoder().decode((await reader.read()).value);
  assert.match(text, /Précalcul de « tree » lancé/);
  const second = await post(base, '/__editor/bake/cabin');
  assert.equal(second.status, 409);
  assert.match((await second.json()).error, /« tree »/);
  controller.abort();                       // page rechargée ou fermée
  // Windows n'a pas de signaux : le processus est arrêté sans pouvoir noter qu'il les a reçus.
  if (process.platform !== 'win32') {
    await waitFor(() => existsSync(marker));
    assert.equal(await readFile(marker, 'utf8'), 'SIGTERM');
  }
  await waitFor(() => middleware.bakingVariant() === null);
  const third = await post(base, '/__editor/bake/cabin'); // relance possible
  assert.equal(third.status, 200);
  const reader3 = third.body.getReader();
  let text3 = '';
  while (!/10 %/.test(text3)) text3 += new TextDecoder().decode((await reader3.read()).value);
  reader3.cancel();
}));

test('éditeur : l’échec est signalé avec son code et le journal', () => withEditor(
  id => `console.error('Échec du précalcul : ${id} introuvable'); process.exit(1);`, async ({ base }) => {
    const text = await (await post(base, '/__editor/bake/tree')).text();
    assert.match(text, /Échec du précalcul : tree introuvable[\s\S]*\[terminé : code 1\]/);
  }));

test('file : un précalcul qui ignore SIGTERM est tué après le délai de grâce', { skip: process.platform === 'win32' && 'Windows n’a pas de signaux' }, async () => {
  const child = spawn(process.execPath, ['-e', "process.on('SIGTERM', () => {}); console.log('prêt'); setInterval(() => {}, 1000);"]);
  await new Promise(resolve => child.stdout.once('data', resolve));
  const closed = new Promise(resolve => child.on('close', (code, signal) => resolve(signal)));
  terminate(child, 200);
  assert.equal(await closed, 'SIGKILL');
  const fake = Object.assign(new EventEmitter(), { exitCode: 0, kill: () => assert.fail('déjà terminé') });
  terminate(fake); // processus déjà terminé : rien à faire
});

// --- Application : repli sur le temps réel si une boucle est invalide ------------------------
function mockFetch(files) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const body = files[String(url)];
    if (body === undefined) return new Response('absent', { status: 404 });
    if (typeof body === 'object' && !(body instanceof Uint8Array)) return Response.json(body);
    const bytes = body instanceof Uint8Array ? body : new TextEncoder().encode(body);
    if (options.headers?.Range) {
      return new Response(bytes.subarray(0, 64), { status: 206, headers: { 'Content-Range': `bytes 0-${Math.min(63, bytes.length - 1)}/${bytes.length}` } });
    }
    return new Response(bytes, { status: 200 });
  };
  return () => { globalThis.fetch = original; };
}
const mp4 = size => { const bytes = new Uint8Array(size); bytes.set([0, 0, 0, 32, 102, 116, 121, 112], 0); return bytes; };

test('application : manifeste incohérent ou vidéo tronquée → autre boucle, sinon temps réel', async () => {
  const settings = { scene: 'tree', renderMode: 'photographic' };
  const { visualKey } = await import('../src/photo-bake.js');
  const key = visualKey(settings);
  const manifest = (dir, bytes) => ({ ...createManifest({ key: dir === 'tree' ? key : 'tree-autre', variant: dir, scene: 'tree', preset: 'draft',
    width: 64, height: 36, frames: 24, settings: { scene: 'tree' }, bytes }) });
  const entry = (dir, visual) => ({ id: dir, dir, scene: 'tree', visualKey: visual, settings: { scene: 'tree' }, width: 64, height: 36, frames: 24 });
  const index = { format: 2, entries: [entry('tree', key), entry('tree-b', 'tree-autre')] };
  let restore = mockFetch({
    '/baked/index.json': index,
    '/baked/tree/manifest.json': manifest('tree', 5000), '/baked/tree/loop.mp4': mp4(2000),   // tronquée
    '/baked/tree-b/manifest.json': manifest('tree-b', 3000), '/baked/tree-b/loop.mp4': mp4(3000)
  });
  try {
    resetShipped();
    const found = await findShipped(settings);
    assert.equal(found?.variant, 'tree-b');
    assert.equal(found.exact, false);
  } finally { restore(); }
  restore = mockFetch({ '/baked/index.json': index, '/baked/tree/manifest.json': { ...manifest('tree', 10), frames: 0 },
    '/baked/tree-b/manifest.json': manifest('tree-b', 10), '/baked/tree-b/loop.mp4': 'pas une vidéo' });
  try {
    resetShipped();
    assert.equal(await findShipped(settings), null, 'aucune boucle valide : temps réel');
  } finally { restore(); resetShipped(); }
  assert.equal(manifestMatches(manifest('tree', 1), entry('tree', key)), true);
  assert.equal(manifestMatches(manifest('tree', 1), { ...entry('tree', key), frames: 48 }), false);
  assert.equal(manifestMatches({ ...manifest('tree', 1), duration: 9 }, entry('tree', key)), false);
  restore = mockFetch({ '/v.mp4': mp4(100) });
  try {
    assert.equal(await probeVideo('/v.mp4', 100), true);
    assert.equal(await probeVideo('/v.mp4', 200), false);
    assert.equal(await probeVideo('/absente.mp4', 100), false);
  } finally { restore(); }
});

// --- Panneau de précalcul de l'éditeur : lecture du journal, état des boucles ----------------
test('journal de précalcul : étape, pourcentage, fin, échec et temps restant', async () => {
  const { parseBakeLog, createEstimator, formatDuration } = await import('../src/editor/bake-log.js');
  let state = parseBakeLog('Précalcul de « tree » lancé…\nDémarrage du serveur de rendu…\ntree : construction de la scène et des textures…\n');
  assert.equal(state.stage, 'construction de la scène et des textures…');
  assert.equal(state.percent, null);
  state = parseBakeLog('tree : 3 %\ntree : 47 %\n');
  assert.deepEqual([state.percent, state.stage, state.done], [47, 'rendu des images', null]);
  state = parseBakeLog('tree : 100 %\ntree : encodage vidéo…\ntree : 24 images 640×360 en 5 s\n1 boucle(s) indexée(s) dans x\n\n[terminé : code 0]\n');
  assert.deepEqual(state.done, { code: 0, cancelled: false });
  assert.equal(state.failure, null);
  state = parseBakeLog('tree : 12 %\n0 boucle(s) indexée(s)\n\nÉchec du précalcul de 1 variante(s) sur 1 :\n  - tree : toutes les images sont noires\n\n[terminé : code 1]\n');
  assert.match(state.failure, /^Échec du précalcul[\s\S]*images sont noires$/);
  assert.equal(parseBakeLog('tree : 5 %\n[terminé : code 130] (annulé)').failure, 'Précalcul annulé.');
  let t = 0;
  const estimator = createEstimator(() => t);
  assert.equal(estimator.update(0), null);
  t = 10_000; assert.equal(estimator.update(10), 90_000);
  t = 11_000; assert.equal(estimator.update(2), null, 'nouvel essai : estimation remise à zéro');
  assert.equal(formatDuration(65_000), '1 min 05 s');
  assert.equal(formatDuration(42_000), '42 s');
});

test('éditeur : état des boucles à jour / périmée / absente', async () => {
  const dir = await temp('bake-status'), out = await temp('bake-status-out');
  try {
    await writeFile(join(dir, 'bake-catalog.json'), JSON.stringify({ format: 1, preset: 'draft', size: '640x360',
      variants: ['tree', 'cabin', 'night'].map(id => ({ id, scene: id, settings: {} })) }));
    await mkdir(join(out, 'tree'), { recursive: true });
    await writeFile(join(out, 'tree', 'manifest.json'), '{}');
    const middleware = createEditorMiddleware({ dir, bakeOut: out, staleCommand: () => [process.execPath, '-e', "console.log('tree'); console.log('cabin')"] });
    const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end(); }));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const data = await (await fetch(`http://127.0.0.1:${server.address().port}/__editor/bake-status`)).json();
      assert.deepEqual(Object.fromEntries(data.variants.map(variant => [variant.id, variant.state])), { tree: 'stale', cabin: 'absent', night: 'fresh' });
      assert.equal(data.baking, null);
    } finally { middleware.stop(); server.close(); }
  } finally { await rm(dir, { recursive: true, force: true }); await rm(out, { recursive: true, force: true }); }
});
