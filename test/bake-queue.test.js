import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBakeQueue, createBakeQueueMiddleware, inWindow } from '../tools/bake-queue.mjs';

const at = hhmm => { const [h, m] = hhmm.split(':').map(Number); return new Date(2026, 11, 24, h, m); };

function fakeSpawner() {
  const children = [];
  const spawnBake = (variant, options) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
    child.variant = variant; child.options = options; child.killed = false;
    child.kill = () => { child.killed = true; queueMicrotask(() => child.emit('close', null)); };
    child.finish = (code = 0) => child.emit('close', code);
    children.push(child);
    return child;
  };
  return { children, spawnBake };
}

async function withQueue(options, run) {
  const root = await mkdtemp(join(tmpdir(), 'winterlight-queue-'));
  const fake = fakeSpawner();
  let clock = at('12:00');
  const queue = createBakeQueue({ root, spawnBake: fake.spawnBake, onBattery: async () => false, now: () => clock, ...options });
  try { await run({ root, queue, fake, setClock: hhmm => { clock = at(hhmm); } }); }
  finally { queue.stop(); await rm(root, { recursive: true, force: true }); }
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('inWindow : fenêtre de jour, passage de minuit et journée entière', () => {
  assert.equal(inWindow(at('10:00'), '09:00', '17:00'), true);
  assert.equal(inWindow(at('17:00'), '09:00', '17:00'), false);
  assert.equal(inWindow(at('08:59'), '09:00', '17:00'), false);
  assert.equal(inWindow(at('23:30'), '22:00', '07:00'), true);
  assert.equal(inWindow(at('00:00'), '22:00', '07:00'), true);
  assert.equal(inWindow(at('06:59'), '22:00', '07:00'), true);
  assert.equal(inWindow(at('07:00'), '22:00', '07:00'), false);
  assert.equal(inWindow(at('12:00'), '22:00', '07:00'), false);
  assert.equal(inWindow(at('03:00'), '00:00', '00:00'), true);
  assert.throws(() => inWindow(at('03:00'), '25:00', '07:00'));
});

test('sans fenêtre, un élément démarre aussitôt, suit la progression et se termine', () => withQueue({}, async ({ root, queue, fake }) => {
  const item = queue.add('tree');
  await settle();
  assert.equal(fake.children.length, 1);
  assert.equal(fake.children[0].variant, 'tree');
  assert.equal(fake.children[0].options.priority, 'low');
  fake.children[0].stdout.emit('data', Buffer.from('\rtree : 42 %   \rtree : 57 %   '));
  let state = queue.snapshot().items[0];
  assert.equal(state.status, 'running');
  assert.equal(state.progress, 0.57);
  fake.children[0].finish(0);
  state = queue.snapshot().items[0];
  assert.equal(state.status, 'done');
  assert.equal(state.progress, 1);
  assert.equal(item.id, state.id);
  const saved = JSON.parse(await readFile(join(root, '.winterlight/bake-queue.json'), 'utf8'));
  assert.equal(saved.items[0].status, 'done');
}));

test('maxParallel 1 : les éléments passent l’un après l’autre ; échec et annulation', () => withQueue({}, async ({ queue, fake }) => {
  queue.add('a'); queue.add('b'); const c = queue.add('c');
  assert.equal(queue.add('a').variant, 'a'); // pas de doublon
  await settle();
  assert.equal(fake.children.length, 1);
  queue.cancel(c.id);
  fake.children[0].finish(1);
  await settle();
  assert.equal(fake.children.length, 2);
  assert.equal(fake.children[1].variant, 'b');
  queue.cancel(queue.snapshot().items[1].id);
  assert.equal(fake.children[1].killed, true);
  await settle(); await settle();
  assert.deepEqual(queue.snapshot().items.map(item => item.status), ['failed', 'cancelled', 'cancelled']);
  assert.equal(fake.children.length, 2);
}));

test('la fenêtre retient le départ, run-now passe outre, et hors fenêtre le précalcul s’arrête pour reprendre', () => withQueue({}, async ({ queue, fake, setClock }) => {
  queue.updateSettings({ window: { enabled: true, start: '22:00', end: '07:00' } });
  queue.add('tree');
  await settle();
  assert.equal(fake.children.length, 0);
  assert.equal(queue.snapshot().window.blocked, 'window');
  setClock('23:15');
  await queue.tick();
  assert.equal(fake.children.length, 1);
  setClock('07:05');
  await queue.tick();
  assert.equal(fake.children[0].killed, true);
  await settle(); await settle();
  assert.equal(queue.snapshot().items[0].status, 'queued');
  assert.equal(fake.children.length, 1);
  await queue.runNow();
  assert.equal(fake.children.length, 2);
  setClock('08:00');
  await queue.tick();
  assert.equal(fake.children[1].killed, false, 'run-now ignore la fenêtre');
}));

test('pauseOnBattery empêche le départ sur batterie', () => withQueue({ onBattery: async () => true }, async ({ queue, fake }) => {
  queue.add('tree');
  await queue.tick();
  assert.equal(fake.children.length, 0);
  assert.equal(queue.snapshot().window.blocked, 'battery');
  queue.updateSettings({ pauseOnBattery: false });
  await queue.tick();
  assert.equal(fake.children.length, 1);
}));

test('la file et les réglages persistent ; un précalcul interrompu est remis en file', () => withQueue({}, async ({ root, queue, fake }) => {
  queue.updateSettings({ priority: 'normal', window: { enabled: true, start: '01:00', end: '05:00' } });
  queue.updateSettings({ window: { enabled: false } });
  queue.add('tree');
  await settle();
  assert.equal(fake.children.length, 1);
  const reloaded = createBakeQueue({ root, spawnBake: fakeSpawner().spawnBake, onBattery: async () => false });
  const state = reloaded.snapshot();
  assert.equal(state.settings.priority, 'normal');
  assert.equal(state.settings.window.start, '01:00');
  assert.equal(state.items[0].status, 'queued');
  assert.throws(() => queue.updateSettings({ priority: 'max' }), /priority/);
  assert.throws(() => queue.updateSettings({ window: { start: '7h' } }), /Heure/);
}));

test('routes HTTP : protection, ajout, réglages, annulation, run-now et SSE', () => withQueue({}, async ({ queue, fake }) => {
  queue.updateSettings({ window: { enabled: true, start: '22:00', end: '07:00' } });
  const middleware = createBakeQueueMiddleware(queue);
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 418; res.end(); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, path, body, headers = { 'X-Winterlight-Editor': '1' }) =>
    fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  try {
    assert.equal((await call('GET', '/__editor/other')).status, 418);
    assert.equal((await call('POST', '/__editor/queue', { variant: 'tree' }, {})).status, 403);
    assert.equal((await call('POST', '/__editor/queue', { variant: 'tree' }, { 'X-Winterlight-Editor': '1', Origin: 'https://exemple.com' })).status, 403);
    assert.equal((await call('POST', '/__editor/queue', { variant: '../x' })).status, 400);

    const controller = new AbortController();
    const events = await fetch(`${base}/__editor/queue/events`, { signal: controller.signal });
    assert.match(events.headers.get('content-type'), /text\/event-stream/);
    const reader = events.body.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    assert.match(first, /^data: \{/);

    const added = await call('POST', '/__editor/queue', { variant: 'tree' });
    assert.equal(added.status, 201);
    const item = await added.json();
    const pushed = new TextDecoder().decode((await reader.read()).value);
    assert.match(pushed, /"variant":"tree"/);
    controller.abort();

    const state = await (await call('GET', '/__editor/queue')).json();
    assert.equal(state.items.length, 1);
    assert.equal(state.window.enabled, true);
    assert.equal(state.window.open, false);
    assert.equal(fake.children.length, 0);

    assert.equal((await call('PUT', '/__editor/queue/settings', { maxParallel: 0 })).status, 400);
    assert.equal((await (await call('PUT', '/__editor/queue/settings', { pauseOnBattery: false })).json()).pauseOnBattery, false);

    assert.equal((await call('POST', '/__editor/queue/run-now')).status, 200);
    assert.equal(fake.children.length, 1);
    const cancelled = await call('POST', `/__editor/queue/${item.id}/cancel`);
    assert.equal((await cancelled.json()).status, 'cancelled');
    assert.equal(fake.children[0].killed, true);
    assert.equal((await call('POST', '/__editor/queue/inconnu/cancel')).status, 404);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
}));
