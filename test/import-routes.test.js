import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEditorMiddleware } from '../tools/editor-server.mjs';
import { MAX_PHOTO_BYTES } from '../tools/import-routes.mjs';

const engine = fileURLToPath(new URL('./fixtures/faux-moteur.mjs', import.meta.url));
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0]);
const editor = { 'X-Winterlight-Editor': '1' };

async function withServer(run, mode = 'reussi') {
  const dir = await mkdtemp(join(tmpdir(), 'winterlight-import-'));
  const importDir = join(dir, 'imports'), calls = [];
  const middleware = createEditorMiddleware({ dir: join(dir, 'content'), importDir,
    importCommand: ({ photo, folder, ia }) => { calls.push({ photo, folder, ia }); return [process.execPath, engine, photo, folder, ia, mode]; } });
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end('next'); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, path, body, headers = editor) => fetch(base + path, { method, headers, body });
  const start = (query = 'ia=non&name=Mon%20salon.JPG', body = jpeg) => call('POST', `/__editor/import?${query}`, body);
  const wait = async id => {
    for (let i = 0; i < 400; i++) {
      const state = await (await call('GET', `/__editor/import/${id}`)).json();
      if (state.fini) return state;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error('calcul jamais terminé');
  };
  try { await run({ call, start, wait, calls, importDir }); }
  finally { middleware.stop(); server.closeAllConnections(); server.close(); await rm(dir, { recursive: true, force: true }); }
}

test('import photo : calcul, avancement, journal et fichiers du résultat', () => withServer(async ({ call, start, wait, calls, importDir }) => {
  const response = await start('ia=oui&name=Mon%20salon%20%C3%A9clair%C3%A9.JPG');
  assert.equal(response.status, 202);
  const { id } = await response.json();
  assert.equal(calls[0].ia, 'oui');
  assert.equal(calls[0].folder, join(importDir, id));
  assert.equal(calls[0].photo, join(importDir, id, 'photo', 'mon-salon-eclaire.jpg'));
  const state = await wait(id);
  assert.equal(state.erreur, null);
  assert.equal(state.pourcent, 100);
  assert.deepEqual(state.modeles, ['photo3d-test-vase.glb']);
  assert.equal(state.actions.length, 2);
  assert.deepEqual(state.verification.map(item => item.ids), [['vase']]);
  assert.equal(state.suivant, 2);
  const next = await (await call('GET', `/__editor/import/${id}?depuis=1`)).json();
  assert.deepEqual(next.actions.map(item => item.action), ['Inventaire en cours']);
  const scene = await (await call('GET', `/__editor/import/${id}/fichier/scene.json`)).json();
  assert.equal(scene.id, 'photo3d-test');
  const glb = await call('GET', `/__editor/import/${id}/fichier/photo3d-test-vase.glb`);
  assert.equal(Buffer.from(await glb.arrayBuffer()).subarray(0, 4).toString(), 'glTF');
}));

test('import photo : un seul calcul à la fois, puis annulation', () => withServer(async ({ call, start, wait }) => {
  const { id } = await (await start()).json();
  const second = await start();
  assert.equal(second.status, 409);
  assert.match((await second.json()).error, /déjà en cours/);
  // Attend que le faux moteur soit à l'écoute avant de l'arrêter.
  while (!(await (await call('GET', `/__editor/import/${id}`)).json()).actions.length) await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal((await call('DELETE', `/__editor/import/${id}`)).status, 200);
  const state = await wait(id);
  assert.equal(state.erreur, 'Calcul annulé.');
  assert.equal((await start()).status, 202, 'le calcul suivant est accepté');
}, 'lent'));

for (const [mode, message] of [['echec', /illisible/], ['plantage', /Photo introuvable/], ['sans-scene', /Aucune scène/]]) {
  test(`import photo : message clair quand le calcul échoue (${mode})`, () => withServer(async ({ start, wait }) => {
    const { id } = await (await start()).json();
    const state = await wait(id);
    assert.match(state.erreur, message);
    assert.deepEqual(state.modeles, []);
  }, mode));
}

test('import photo : requêtes refusées (origine, type, taille, noms de fichiers)', () => withServer(async ({ call, start, calls, importDir }) => {
  assert.equal((await call('POST', '/__editor/import?ia=non', jpeg, {})).status, 403);
  assert.equal((await call('POST', '/__editor/import?ia=non', jpeg, { ...editor, Origin: 'https://exemple.org' })).status, 403);
  assert.equal((await start('ia=peutetre')).status, 400);
  assert.equal((await start('ia=non&name=a.gif', Buffer.from('GIF89a-pas-une-photo'))).status, 415);
  assert.equal((await start('ia=non&name=grande.jpg', Buffer.concat([jpeg, Buffer.alloc(MAX_PHOTO_BYTES)]))).status, 413);
  assert.equal(calls.length, 0, 'aucun calcul lancé');
  await assert.rejects(readdir(importDir), 'rien écrit');
  const { id } = await (await start()).json();
  for (const name of ['..%2F..%2Fetat.json', '%2Fetc%2Fpasswd', 'etat.json', 'photo', '..%5Cscene.json', '.cache.glb']) {
    assert.equal((await call('GET', `/__editor/import/${id}/fichier/${name}`)).status, 400, name);
  }
  assert.equal((await call('GET', '/__editor/import/..%2F..')).status, 400);
  assert.equal((await call('GET', '/__editor/import/inconnu')).status, 404);
}));
