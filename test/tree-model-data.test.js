import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BUILTIN_TREE_DEFINITIONS, TREE_NUMBERS, TREE_PARAM_INFO, TreeModelError, buildTreeModel, mergeTreeModels, validateTreeModel
} from '../src/tree-model-data.js';
import { TREE_MODELS } from '../src/tree-models.js';
import { createEditorMiddleware } from '../tools/editor-server.mjs';

const valid = {
  id: 'sapin-test', name: { fr: 'Sapin d’essai', en: 'Test fir' }, species: 'fir', tiers: 18, droop: .2, shoot: .4,
  irregularity: .1, base: 'pot', profile: [.05, .3, .32, .28, .22, .15, .08, .02], frosted: true
};

function errorsOf(raw) {
  try { validateTreeModel(raw); } catch (error) { assert.ok(error instanceof TreeModelError); return error.errors; }
  assert.fail('validation attendue en échec');
}

test('un modèle valide est accepté et normalisé', () => {
  const data = validateTreeModel({ ...valid, seed: 4, crownWidth: 1.2, tint: [.3, .4, .2] });
  assert.equal(data.id, 'sapin-test');
  assert.deepEqual(data.name, { fr: 'Sapin d’essai', en: 'Test fir' });
  assert.equal(data.seed, 4);
  assert.equal(data.branchDensity, undefined);
});

test('la validation rejette chaque borne avec un message en français', () => {
  const cases = {
    species: 'oak', base: 'crate', tiers: 3.5, droop: 1, shoot: .1, irregularity: .7, branchDensity: 3,
    needleLength: .2, crownWidth: 2, trunkHeight: .5, seed: 1.5, frosted: 'oui', id: 'Sapin', profile: [.1, .2]
  };
  for (const [key, value] of Object.entries(cases)) {
    const errors = errorsOf({ ...valid, [key]: value });
    assert.equal(errors.length, 1, `${key} : ${errors}`);
    assert.match(errors[0], new RegExp(key === 'id' ? 'id' : key));
  }
  assert.match(errorsOf({ ...valid, tiers: 41 })[0], /entier entre 4 et 40/);
  assert.match(errorsOf({ ...valid, profile: Array(65).fill(.1) })[0], /8 à 64/);
  assert.match(errorsOf({ ...valid, profile: [...valid.profile.slice(1), 1.2] })[0], /entre 0 et 1/);
  assert.match(errorsOf({ ...valid, name: { en: 'x' } })[0], /name\.fr/);
  assert.match(errorsOf({ ...valid, couleur: 'rouge' })[0], /inconnu « couleur »/);
  assert.equal(errorsOf({ id: 'x' }).length, 8);
  assert.throws(() => validateTreeModel(valid, { expectedId: 'autre' }), /ne correspond pas/);
  assert.throws(() => validateTreeModel([]), TreeModelError);
});

test('chaque paramètre a un libellé et une description', () => {
  for (const key of [...Object.keys(TREE_NUMBERS), 'id', 'name', 'species', 'base', 'profile', 'seed', 'frosted']) {
    assert.ok(TREE_PARAM_INFO[key]?.label && TREE_PARAM_INFO[key]?.description, key);
  }
});

test('les modèles intégrés sont valides et inchangés sans paramètres optionnels', () => {
  assert.equal(BUILTIN_TREE_DEFINITIONS.length, 42);
  for (const def of BUILTIN_TREE_DEFINITIONS) validateTreeModel(def);
  const nordmann = TREE_MODELS.find(model => model.id === 'nordmann');
  assert.deepEqual([nordmann.species, nordmann.tiers, nordmann.droop, nordmann.shoot, nordmann.irregularity, nordmann.base, nordmann.seed],
    ['fir', 19, .12, .36, .12, 'wood', 0]);
  assert.equal(nordmann.label, 'Nordmann vert profond');
  assert.ok(TREE_MODELS.every(model => model.interior && !model.custom));
  assert.deepEqual(mergeTreeModels(BUILTIN_TREE_DEFINITIONS, []), TREE_MODELS);
});

test('la fusion remplace un intégré de même id, ajoute les nouveaux et ignore les invalides', () => {
  const override = { ...BUILTIN_TREE_DEFINITIONS[1], seed: undefined, tiers: 9, name: { fr: 'Bleu revu' } };
  delete override.seed;
  const ignored = [];
  const models = mergeTreeModels(BUILTIN_TREE_DEFINITIONS, [
    ['sapin-test', valid], ['bleu-glacier', override], ['casse', { ...valid, id: 'casse', tiers: 99 }], ['decale', valid]
  ], { onError: id => ignored.push(id) });
  assert.deepEqual(ignored.sort(), ['casse', 'decale']);
  assert.equal(models.length, 43);
  assert.equal(models[1].id, 'bleu-glacier');
  assert.equal(models[1].tiers, 9);
  assert.equal(models[1].seed, 1, 'graine du modèle intégré conservée');
  assert.equal(models[1].label, 'Bleu revu');
  assert.ok(models[1].custom && models[1].builtin);
  const added = models.at(-1);
  assert.equal(added.id, 'sapin-test');
  assert.equal(added.seed, 42);
  assert.ok(added.custom && !added.builtin && added.interior && added.outdoor && added.frosted);
  assert.equal(added.tint.length, 3);
});

test('les paramètres optionnels modulent le modèle rendu', () => {
  const plain = buildTreeModel(valid);
  const tuned = buildTreeModel({ ...valid, crownWidth: 1.5, branchDensity: 2, needleLength: .5 });
  assert.ok(tuned.profile.every((r, i) => Math.abs(r - Math.min(1, plain.profile[i] * 1.5)) < 1e-12));
  // Étages et pousses restent bruts : densité et longueur d'aiguilles sont appliquées par conifer.js.
  assert.equal(tuned.tiers, 18);
  assert.equal(tuned.shoot, .4);
  assert.equal(tuned.branchDensity, 2);
  assert.equal(tuned.needleLength, .5);
  const bare = buildTreeModel({ ...valid, trunkHeight: .25 });
  assert.equal(bare.trunkHeight, .25);
  const last = bare.profile.length - 1;
  assert.ok(bare.profile.every((r, i) => i / last >= .25 || r === 0), 'rayon nul sous le fût');
  assert.equal(bare.profile[last], plain.profile.at(-1));
  assert.ok(Math.max(...bare.profile) - Math.max(...plain.profile) < 1e-12);
});

async function withServer(run) {
  const dir = await mkdtemp(join(tmpdir(), 'winterlight-trees-'));
  const middleware = createEditorMiddleware({ dir });
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, path, body, headers = { 'X-Winterlight-Editor': '1' }) =>
    fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body });
  try { await run({ dir, call }); } finally { server.close(); await rm(dir, { recursive: true, force: true }); }
}

test('l’API de l’éditeur liste, crée, remplace et supprime des modèles de sapins', () => withServer(async ({ dir, call }) => {
  let list = await (await call('GET', '/__editor/trees')).json();
  assert.equal(list.length, 42);
  assert.ok(list.every(item => item.builtin && !item.custom));
  assert.equal((await call('POST', '/__editor/trees/sapin-test', JSON.stringify(valid))).status, 201);
  assert.equal((await call('POST', '/__editor/trees/sapin-test', JSON.stringify(valid))).status, 409);
  assert.equal(JSON.parse(await readFile(join(dir, 'trees/sapin-test.json'), 'utf8')).tiers, 18);
  const override = { ...BUILTIN_TREE_DEFINITIONS[0], tiers: 30 };
  assert.equal((await call('PUT', '/__editor/trees/nordmann', JSON.stringify(override))).status, 200);
  const bad = await call('PUT', '/__editor/trees/sapin-test', JSON.stringify({ ...valid, droop: 2 }));
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).details[0], /droop/);
  assert.equal((await call('PUT', '/__editor/trees/autre', JSON.stringify(valid))).status, 400);
  assert.equal((await call('PUT', '/__editor/trees/sapin-test', JSON.stringify(valid), {})).status, 403);
  assert.equal((await call('DELETE', '/__editor/trees/sapin-test', undefined, { 'X-Winterlight-Editor': '1', Origin: 'https://exemple.com' })).status, 403);
  await mkdir(join(dir, 'trees'), { recursive: true });
  await writeFile(join(dir, 'trees/casse.json'), '{');
  list = await (await call('GET', '/__editor/trees')).json();
  assert.equal(list.find(item => item.id === 'nordmann').tiers, 30);
  assert.ok(list.find(item => item.id === 'nordmann').custom);
  assert.ok(list.find(item => item.id === 'sapin-test').custom);
  assert.ok(list.find(item => item.id === 'casse').error);
  assert.equal((await call('DELETE', '/__editor/trees/bleu-glacier')).status, 400);
  assert.equal((await call('DELETE', '/__editor/trees/nordmann')).status, 200);
  assert.equal((await call('DELETE', '/__editor/trees/sapin-test')).status, 200);
  assert.equal((await call('DELETE', '/__editor/trees/sapin-test')).status, 404);
  assert.equal(existsSync(join(dir, 'trees/nordmann.json')), false);
  list = await (await call('GET', '/__editor/trees')).json();
  assert.equal(list.find(item => item.id === 'nordmann').tiers, 19);
}));
