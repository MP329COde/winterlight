import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { concepts, findAssets, score, useAsset } from '../tools/ai/assets.mjs';
import { adaptGlb, glbBounds, glbInfo, packGltf, parseGlb } from '../tools/ai/glb.mjs';
import { repairParts } from '../tools/ai/repair.mjs';
import { runTool } from '../tools/ai/executor.mjs';
import { asksNewScene, createAgent } from '../tools/ai/agent.mjs';
import { arrangeCopies, checkLayout, placeElement, sideAxis } from '../src/ai/layout.js';
import { recipeToGlb } from '../src/model-glb.js';

process.env.WINTERLIGHT_ASSET_CACHE = join(await mkdtemp(join(tmpdir(), 'wl-cache-')), 'catalogue.json');
const chest = () => Buffer.from(recipeToGlb({ id: 'caisse', name: { fr: 'Caisse' }, parts: [{ shape: 'box', size: [1, .5, 1], position: [0, .25, 0] }] }));
const workspace = () => mkdtemp(join(tmpdir(), 'wl-agent-'));
const offline = async () => { throw new Error('hors ligne'); };

test('recherche : français et anglais, le nom d’objet compte avant les qualités', () => {
  assert.deepEqual(concepts('Fauteuil en bois').map(c => [c.key, c.noun]), [['fauteuil', true], ['bois', false]]);
  const wanted = concepts('fauteuil en bois');
  assert.ok(score(wanted, { name: 'Arm Chair 01', tags: 'wood' }) > score(wanted, { name: 'Sofa' }));
  assert.equal(score(wanted, { name: 'Wooden Bucket', tags: 'wood' }), 0);
});

test('glb : adaptation de couleur et de hauteur, glTF éclaté réuni en un fichier', () => {
  const adapted = adaptGlb(chest(), { color: '#ff0000', height: 2 });
  assert.deepEqual(glbInfo(adapted).size, [4, 2, 4]);
  assert.deepEqual(parseGlb(adapted).json.materials[0].pbrMetallicRoughness.baseColorFactor, [1, 0, 0, 1]);
  assert.throws(() => adaptGlb(chest(), { tint: '#ffffff', materials: ['absent'] }), /matériau/);
  const { json, bin } = parseGlb(chest());
  json.buffers = [{ uri: 'a.bin', byteLength: bin.length }];
  json.images = [{ uri: 't.png' }];
  const packed = parseGlb(packGltf(json, new Map([['a.bin', bin], ['t.png', Buffer.from('image')]])));
  assert.equal(packed.json.images[0].mimeType, 'image/png');
  assert.deepEqual(glbBounds(packed.json).size, [1, .5, 1]);
});

test('catalogue personnel : trouvé, téléchargé une fois, hôte étranger refusé, panne signalée', async () => {
  const dir = await workspace();
  let downloads = 0;
  const fetcher = async url => {
    if (url === 'https://cat.test/c.json') return new Response(JSON.stringify({ name: 'Perso', assets: [
      { name: 'Oak Bench', url: 'banc.glb', license: 'CC0' }, { name: 'Bench ailleurs', url: 'https://autre.test/x.glb' }] }));
    if (url === 'https://cat.test/banc.glb') { downloads++; return new Response(chest()); }
    throw new Error('hors ligne');
  };
  const libraries = ['https://cat.test/c.json'];
  const { results, errors } = await findAssets(dir, 'banc', { fetcher, libraries });
  assert.equal(results.length, 1);
  assert.ok(errors.length >= 1);
  const first = await useAsset(dir, results[0].id, { fetcher, libraries });
  const second = await useAsset(dir, results[0].id, { fetcher, libraries });
  assert.equal(first.path, 'content/models/oak-bench.glb');
  assert.equal(second.downloaded, false);
  assert.equal(downloads, 1);
});

test('créer : le modèle existant est proposé d’abord, le même appel répété construit', async () => {
  const dir = await workspace(), ctx = { dir, config: {}, state: {}, fetch: offline };
  const parts = [{ type: 'cube', size: 1, color: 'brown' }];
  await runTool('build_model', { name: 'Banc de neige', parts }, ctx);
  ctx.state = {};
  assert.match((await runTool('build_model', { name: 'Banc rouge', parts }, ctx)).text, /Rien n’est construit/);
  assert.match((await runTool('build_model', { name: 'Banc rouge', parts }, ctx)).text, /Objet créé/);
  assert.deepEqual(repairParts(parts)[0], { type: 'cube', shape: 'box', size: [1, 1, 1], color: '#6b4a2f' });
  const batch = await runTool('build_models', { models: [{ name: 'Poutre', parts }, { name: 'Vide', parts: [] }] }, ctx);
  assert.match(batch.text, /1\. Objet créé/);
  assert.match(batch.text, /2\. Vide : ÉCHEC/);
});

test('placement : sur, à côté (vu de la caméra), copies, problèmes repérés', () => {
  const element = { id: 'a', type: 'gift', position: [3, 0, 3], rotation: [0, 0, 0], scale: [1, 1, 1], params: {} };
  const box = { min: [2.5, 0, 2.5], max: [3.5, 1, 3.5] };
  const table = { min: [-1, 0, -1], max: [1, .8, 1] };
  const camera = { position: [0, 2, 6], target: [0, 1, 0] };
  const boxes = new Map([['a', box], ['table', table]]);
  assert.deepEqual(placeElement(element, box, { on: 'table' }, boxes, camera).position, [0, .8, 0]);
  assert.deepEqual(placeElement(element, box, { beside: 'table', side: 'left', gap: .5 }, boxes, camera).position, [-2, 0, 0]);
  assert.deepEqual(sideAxis('front', camera), [2, 1]);
  const line = arrangeCopies(element, { count: 5, step: [0, 0, 2] }, box);
  assert.equal(line.adds.length, 4);
  assert.deepEqual(line.adds[3].position, [3, 0, 11]);
  assert.equal(arrangeCopies(element, { count: 20, layout: 'circle', radius: 3 }, box).adds.length, 19);
  const issues = checkLayout([{ id: 'table', box: table }, { id: 'a', box: { min: [0, 2, 0], max: [1, 3, 1] } }, { id: 'b', box: table }]);
  assert.ok(issues.some(i => /a : à 2 m du sol/.test(i)) && issues.some(i => /chevauchent/.test(i)));
});

test('scène : créée seulement sur demande explicite quand une scène est ouverte', async () => {
  assert.ok(asksNewScene('Crée une nouvelle scène de chalet') && asksNewScene('fais-moi un fond avec un sapin'));
  assert.ok(!asksNewScene('ajoute un fauteuil à la scène') && !asksNewScene('reproduis cette photo'));
  const dir = await workspace(), results = [];
  const bridge = { connected: () => true, call: async action => (action === 'state' ? { scene: 'ouverte' } : {}) };
  const replies = [{ text: '', calls: [{ id: '1', name: 'create_scene', args: { label: 'Autre' } }] }, { text: 'Fini.', calls: [] }];
  const agent = createAgent({ dir, bridge, emit: e => { if (e.type === 'tool_result') results.push(e); },
    readConfig: async () => ({ provider: 'ollama', models: { ollama: 'faux' }, maxSteps: 4, contextTokens: 16000, verify: false }),
    deps: { chat: async () => replies.shift(), contextWindow: async () => 16000, listModels: async () => [] } });
  await agent.send('ajoute un fauteuil');
  assert.equal(results[0].ok, false);
  assert.match(results[0].text, /pas demandé/);
});

test('toutes les langues : recherche et demande de nouvelle scène', () => {
  for (const query of ['Sessel aus Holz', 'poltrona de madeira', 'sillón', '扶手椅', '木の肘掛け椅子', 'кресло']) {
    assert.ok(concepts(query).some(c => c.key === 'fauteuil'), query);
  }
  for (const text of ['Create a new scene', 'Crea una escena nueva', 'Erstelle eine neue Szene', 'Crie um novo cenário', 'Crea un nuovo sfondo',
    '新しいシーンを作って', '创建一个新场景', 'Создай новую сцену', '새 장면 만들어 줘']) assert.ok(asksNewScene(text), text);
  for (const text of ['Add an armchair to the scene', 'Ajoute un sapin au fond de la pièce', '在场景里加一把椅子', 'このシーンに椅子を追加して']) assert.ok(!asksNewScene(text), text);
});

test('réaliste par défaut : matière texturée, arêtes adoucies, exportées dans le .glb', async () => {
  const [wood, cushion] = repairParts([{ shape: 'box', size: [1, .1, .5], color: '#6b4a2f' }, { shape: 'box', name: 'coussin', size: [1, .2, .5] }], { realistic: true });
  assert.deepEqual([wood.finish, cushion.finish], ['wood', 'fabric']);
  assert.ok(wood.bevel > 0 && wood.roughness === .55);
  const { json } = parseGlb(recipeToGlb({ id: 'planche', name: { fr: 'Planche' }, parts: [wood, { ...wood, position: [0, 1, 0] }] }));
  assert.equal(json.images.length, 2);
  assert.ok(json.meshes.every(mesh => mesh.primitives[0].attributes.TEXCOORD_0 !== undefined));
  assert.equal(json.materials[0].pbrMetallicRoughness.baseColorTexture.index, 0);
});
