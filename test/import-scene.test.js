import test from 'node:test';
import assert from 'node:assert/strict';
import { importScene } from '../src/editor/import-scene.js';
import { modelFileName } from '../tools/scene-files.mjs';

const file = (name, content = '') => ({ name, text: async () => content });
const scene = elements => file('scene.json', JSON.stringify({ format: 1, id: 'chalet', base: 'empty', label: { fr: 'Chalet' }, elements }));
const wall = { id: 'mur-1', type: 'wall', params: {} };

test('import : la scène garde chaque élément séparé et prend un identifiant libre', async () => {
  const data = await importScene([scene([wall, { id: 'guirlande-1', type: 'stringlights', params: {} }])], { taken: ['chalet'] });
  assert.notEqual(data.id, 'chalet');
  assert.deepEqual(data.elements.map(item => item.type), ['wall', 'stringlights']);
});

test('import : un modèle cité est envoyé une seule fois et son chemin est réécrit', async () => {
  const model = id => ({ id, type: 'model', model: 'content/models/vase.glb', params: {} });
  const sent = [];
  const data = await importScene([scene([model('vase-1'), model('vase-2')]), file('vase.glb')],
    { upload: async f => { sent.push(f.name); return { path: 'content/models/vase-2.glb' }; } });
  assert.deepEqual(sent, ['chalet-vase.glb']);
  assert.ok(data.elements.every(item => item.model === 'content/models/vase-2.glb'));
});

test('import : un modèle manquant ou une scène invalide n’écrit rien', async () => {
  const upload = async () => assert.fail('aucun envoi attendu');
  await assert.rejects(importScene([scene([{ id: 'x', type: 'model', model: 'x.glb' }])], { upload }), /manquants/);
  await assert.rejects(importScene([scene([{ id: 'x', type: 'inconnu' }]), file('x.glb')], { upload }), /invalide/i);
  await assert.rejects(importScene([file('a.glb')], { upload }), /scene\.json/);
});

test('import : un réimport de même nom n’écrase pas les modèles précédents', async () => {
  const model = (id, name) => ({ id, type: 'model', model: `content/models/${name}`, params: {} });
  const long = `chalet-${'x'.repeat(60)}`;
  const names = ['chalet-mur.glb', `${long}-a.glb`, `${long}-b.glb`];
  const files = [scene(names.map((name, i) => model(`m-${i}`, name))), ...names.map(name => file(name))];
  const sent = [];
  const upload = async f => { sent.push(f.name); return { path: `content/models/${f.name}` }; };
  const first = await importScene(files, { upload });
  const second = await importScene(files, { taken: [first.id], upload });
  assert.equal(sent[0], 'chalet-mur.glb');
  assert.equal(sent[3], 'chalet-2-mur.glb');
  assert.equal(new Set(sent).size, 6, 'six fichiers distincts');
  assert.ok(sent.every(name => modelFileName(name) === name), 'noms acceptés tels quels par le serveur');
  assert.deepEqual(second.elements.map(item => item.model), sent.slice(3).map(name => `content/models/${name}`));
});
