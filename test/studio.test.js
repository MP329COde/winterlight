import assert from 'node:assert/strict';
import test from 'node:test';
import { createContentStore } from '../src/studio/content-store.js';
import { collectFiles, filterItems, packageMeta, proposalIssue, readCredits, remix, reportIssue } from '../src/studio/packaging.js';
import { createSceneData } from '../src/scene-data.js';
import { BUILTIN_TREE_DEFINITIONS } from '../src/tree-model-data.js';

const encode = value => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value));
function memoryFs(initial = {}) {
  const files = new Map(Object.entries(initial).map(([path, value]) => [path, encode(value)]));
  return {
    files,
    read: async path => files.get(path) ?? null,
    write: async (path, bytes) => { files.set(path, bytes); },
    remove: async path => files.delete(path),
    list: async dir => {
      const entries = new Map();
      for (const [path, bytes] of files) {
        if (!path.startsWith(`${dir}/`)) continue;
        const [name, ...rest] = path.slice(dir.length + 1).split('/');
        entries.set(name, { name, bytes: bytes.length, dir: rest.length > 0 });
      }
      return [...entries.values()];
    }
  };
}
const glb = encode('glTFxxxx');
const tree = () => { const { id, ...rest } = structuredClone(BUILTIN_TREE_DEFINITIONS[0]); return { ...rest, id: 'mon-sapin' }; };

test('atelier : scène créée, listée, inscrite au catalogue puis supprimée', async () => {
  const store = createContentStore(memoryFs());
  const scene = createSceneData({ id: 'veillee', label: 'Veillée' });
  await store.createScene(scene);
  await assert.rejects(store.createScene(scene), { status: 409 });
  assert.deepEqual((await store.listScenes()).map(item => item.id), ['veillee']);
  assert.ok((await store.catalog()).variants.some(item => item.id === 'veillee'));
  await store.deleteScene('veillee');
  assert.equal(await store.readScene('veillee'), null);
  assert.ok(!(await store.catalog()).variants.some(item => item.id === 'veillee'));
});

test('atelier : modèles assainis et vérifiés, identifiants refusés', async () => {
  const fs = memoryFs(), store = createContentStore(fs);
  assert.equal((await store.saveModel('../Mon Renne.GLB', glb)).path, 'content/models/mon-renne.glb');
  await assert.rejects(store.saveModel('faux.glb', encode('nope')), /glTF/);
  await assert.rejects(store.saveModel('script.js', glb), /glb/);
  await assert.rejects(store.readScene('../secret'), /invalide/);
});

test('contenu d’une scène : modèles, sapins personnalisés et boucle', async () => {
  const scene = createSceneData({ id: 'veillee', label: 'Veillée' });
  scene.elements = [
    { id: 'a', type: 'tree', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], params: { model: 'mon-sapin' } },
    { id: 'b', type: 'model', model: 'content/models/renne.glb', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], params: {} }
  ];
  const fs = memoryFs({
    'content/scenes/veillee.json': scene, 'content/trees/mon-sapin.json': tree(), 'content/models/renne.glb': 'glTF',
    'baked/veillee/manifest.json': { video: 'loop.mp4', poster: 'poster.webp' }, 'baked/veillee/loop.mp4': 'v', 'baked/veillee/poster.webp': 'p'
  });
  const { files, loop, data } = await collectFiles(fs, { id: 'veillee' });
  assert.equal(loop, true);
  assert.deepEqual(files, ['baked/veillee/loop.mp4', 'baked/veillee/manifest.json', 'baked/veillee/poster.webp',
    'content/models/renne.glb', 'content/scenes/veillee.json', 'content/trees/mon-sapin.json']);
  const meta = packageMeta({ id: 'veillee', data, author: 'Ana', license: 'CC0-1.0' });
  assert.equal(meta.name, 'Veillée');
  assert.equal(meta.variant.scene, 'veillee');
  assert.match(proposalIssue(meta).title, /^\[Proposition\] Veillée/);
});

test('remix : nouvelle copie, crédits conservés, modèle différent jamais écrasé', async () => {
  const scene = createSceneData({ id: 'veillee', label: 'Veillée' });
  scene.elements = [{ id: 'b', type: 'model', model: 'content/models/renne.glb', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], params: {} }];
  const fs = memoryFs({
    'library/veillee/content/scenes/veillee.json': scene, 'library/veillee/content/models/renne.glb': 'glTF-distant',
    'content/models/renne.glb': 'glTF-local'
  });
  const item = { id: 'veillee', name: 'Veillée', author: 'Ana', license: 'CC-BY-4.0',
    files: [{ path: 'content/scenes/veillee.json' }, { path: 'content/models/renne.glb' }] };
  const copy = await remix(fs, item);
  assert.equal(copy.id, 'veillee-remix');
  assert.equal(copy.data.elements[0].model, 'content/models/veillee-renne.glb');
  assert.equal(new TextDecoder().decode(fs.files.get('content/models/renne.glb')), 'glTF-local');
  assert.equal((await readCredits(fs))['scene/veillee-remix'].author, 'Ana');
  assert.equal((await remix(fs, item)).id, 'veillee-remix-2');
});

test('catalogue : recherche sans accents, filtres par type et origine', () => {
  const items = [{ id: 'veillee', name: 'Veillée bleue', official: true }, { id: 'bleu', name: 'Sapin bleu', kind: 'tree', author: 'Zoé' }];
  assert.deepEqual(filterItems(items, { query: 'veillee' }).map(i => i.id), ['veillee']);
  assert.deepEqual(filterItems(items, { query: 'bleu', kind: 'tree' }).map(i => i.id), ['bleu']);
  assert.deepEqual(filterItems(items, { origin: 'community' }).map(i => i.id), ['bleu']);
  assert.deepEqual(filterItems(items, { query: 'zoe' }).map(i => i.id), ['bleu']);
  assert.match(reportIssue(items[1], 'Autre', 'x').title, /^\[Signalement\] Sapin bleu/);
});

test('atelier : un objet 3D produit son .glb et ne se supprime pas tant qu’il sert', async () => {
  const fs = memoryFs(), store = createContentStore(fs);
  const recipe = { format: 1, id: 'socle', name: 'Socle', parts: [{ id: 'p1', shape: 'box' }] };
  const { model } = await store.createRecipe(recipe);
  assert.equal(new TextDecoder().decode(fs.files.get(model.path).subarray(0, 4)), 'glTF');
  const scene = createSceneData({ id: 'veillee', label: 'Veillée' });
  scene.elements = [{ id: 'b', type: 'model', model: model.path, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], params: {} }];
  await store.saveScene(scene);
  await assert.rejects(store.deleteModel('socle.glb'), { status: 409 });
  await store.deleteModel('socle.glb', true);
  assert.equal(await store.readRecipe('socle'), null);
});
