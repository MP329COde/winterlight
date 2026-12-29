import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEditorMiddleware } from '../tools/editor-server.mjs';
import { modelFileName } from '../tools/scene-files.mjs';
import { makeCubeGlb } from './fixtures/glb.js';

async function withServer(run) {
  const dir = await mkdtemp(join(tmpdir(), 'winterlight-editor-'));
  const middleware = createEditorMiddleware({ dir, bakeCommand: id => [process.execPath, '-e', `console.log('bake ${id} 50 %'); console.log('100 %')`] });
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end('next'); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, path, body, headers = { 'X-Winterlight-Editor': '1' }) => fetch(base + path, {
    method, headers: { ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...headers }, body
  });
  try { await run({ dir, call }); }
  finally { server.close(); await rm(dir, { recursive: true, force: true }); }
}

test('les imports de module Vite (?import&url) sont laissés à Vite', () => withServer(async ({ call }) => {
  const response = await call('GET', '/content/models/absent.glb?import&url&no-inline');
  assert.equal(await response.text(), 'next');
}));

const scene = { format: 1, id: 'veillee', base: 'empty', label: { fr: 'Veillée' }, elements: [{ id: 'cadeau', type: 'gift', position: [1, 0, 0] }] };

test('l’éditeur crée, relit, met à jour et supprime une scène avec son précalcul', () => withServer(async ({ dir, call }) => {
  assert.equal((await call('POST', '/__editor/scenes/veillee', JSON.stringify(scene))).status, 201);
  assert.equal((await call('POST', '/__editor/scenes/veillee', JSON.stringify(scene))).status, 409);
  const saved = JSON.parse(await readFile(join(dir, 'scenes/veillee.json'), 'utf8'));
  assert.deepEqual(saved.elements[0].position, [1, 0, 0]);
  let catalog = JSON.parse(await readFile(join(dir, 'bake-catalog.json'), 'utf8'));
  assert.ok(catalog.variants.some(item => item.id === 'veillee' && item.scene === 'veillee'));
  const updated = { ...scene, elements: [{ ...scene.elements[0], position: [2, 0, 0] }] };
  assert.equal((await call('PUT', '/__editor/scenes/veillee', JSON.stringify(updated))).status, 200);
  assert.deepEqual((await (await call('GET', '/__editor/scenes/veillee')).json()).elements[0].position, [2, 0, 0]);
  assert.deepEqual((await (await call('GET', '/__editor/scenes')).json()).map(item => item.id), ['veillee']);
  const bake = await call('POST', '/__editor/bake/veillee');
  assert.match(await bake.text(), /bake veillee 50 %[\s\S]*code 0/);
  assert.equal((await call('DELETE', '/__editor/scenes/veillee')).status, 200);
  catalog = JSON.parse(await readFile(join(dir, 'bake-catalog.json'), 'utf8'));
  assert.equal(catalog.variants.some(item => item.id === 'veillee'), false);
  assert.equal((await call('GET', '/__editor/scenes/veillee')).status, 404);
  assert.equal(await (await call('GET', '/__editor/scenes/veillee?optional=1')).json(), null);
}));

test('une surcharge de scène existante n’entre pas dans le catalogue', () => withServer(async ({ dir, call }) => {
  assert.equal((await call('PUT', '/__editor/scenes/tree', JSON.stringify({ format: 1, id: 'tree', base: 'tree', remove: ['tree-gifts'] }))).status, 200);
  assert.equal(existsSync(join(dir, 'bake-catalog.json')), false);
}));

test('les écritures refusent les chemins détournés, les requêtes étrangères et les fichiers invalides', () => withServer(async ({ dir, call }) => {
  for (const id of ['..%2F..%2Fetc', 'A', '-x', '%2e%2e', 'x.json']) {
    const status = (await call('PUT', `/__editor/scenes/${id}`, JSON.stringify(scene))).status;
    assert.ok(status === 400 || status === 404, `${id} : ${status}`);
  }
  assert.equal((await call('PUT', '/__editor/scenes/autre', JSON.stringify(scene))).status, 400);
  assert.equal((await call('PUT', '/__editor/scenes/veillee', JSON.stringify(scene), {})).status, 403);
  assert.equal((await call('PUT', '/__editor/scenes/veillee', JSON.stringify(scene), { 'X-Winterlight-Editor': '1', Origin: 'https://exemple.com' })).status, 403);
  assert.equal((await call('PUT', '/__editor/scenes/veillee', '{"format":1,')).status, 400);
  const invalid = await call('PUT', '/__editor/scenes/veillee', JSON.stringify({ ...scene, elements: [{ id: 'x', type: 'model', model: '../../x.glb' }] }));
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).details.join(), /content\/models/);
  assert.equal((await call('POST', '/__editor/models?name=..%2F..%2Fevil.glb', makeCubeGlb())).status, 201);
  assert.deepEqual(await readdir(join(dir, 'models')), ['evil.glb']);
  assert.equal((await call('POST', '/__editor/models?name=x.exe', makeCubeGlb())).status, 400);
  assert.equal((await call('POST', '/__editor/models?name=faux.glb', Buffer.from('pas un glb'))).status, 400);
  assert.equal((await call('GET', '/content/models/..%2F..%2Fpackage.json')).status, 400);
  assert.equal((await call('GET', '/content/models/absent.glb')).status, 404);
  assert.equal((await call('GET', '/content/models/evil.glb')).headers.get('content-type'), 'model/gltf-binary');
  assert.equal(modelFileName('Lanterne Rouge (v2).GLB'), 'lanterne-rouge-v2.glb');
  assert.equal(existsSync(join(dir, 'scenes')), false);
}));

test('les versions d’une scène sont des fichiers à côté du contenu, sans doublon', async () => {
  const root = await mkdtemp(join(tmpdir(), 'winterlight-versions-'));
  const middleware = createEditorMiddleware({ dir: join(root, 'content') });
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/__editor/versions`;
  const add = async doc => (await (await fetch(`${url}/veillee`, {
    method: 'POST', headers: { 'X-Winterlight-Editor': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ doc, author: 'moi' })
  })).json()).added;
  try {
    assert.equal(await add('a'), true);
    assert.equal(await add('a'), false);
    assert.equal(await add('b'), true);
    const list = await (await fetch(`${url}/veillee`)).json();
    assert.deepEqual(list.map(entry => entry.doc), ['a', 'b']);
    assert.equal((await readdir(join(root, '.winterlight/versions/veillee'))).length, 2);
    assert.deepEqual((await (await fetch(url)).json()).map(entry => entry.doc), ['b']);
    assert.equal((await fetch(`${url}/..%2Ffuite`)).status, 400);
  } finally { server.close(); await rm(root, { recursive: true, force: true }); }
});
