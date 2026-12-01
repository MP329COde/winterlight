import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BUILTIN_DECOR_MODELS, COMPONENT_FAMILIES, ComponentModelError, READ_BY_BUILDERS, defaultParams, mergeComponentPresets,
  resolveComponent, serializeComponentModel, validateComponentModel, validateParam
} from '../src/component-models.js';
import { decorBase, decorModels, resolveDecorSettings, selectVariant } from '../src/decor-models.js';
import { defaults, validateSettings } from '../src/settings.js';
import { createEditorMiddleware } from '../tools/editor-server.mjs';

const valid = { id: 'ma-cheminee', name: { fr: 'Ma cheminée', en: 'My fireplace' }, base: 'brick', params: { width: 1.2, stoneTint: '#AA8866', soot: true } };

function errorsOf(family, raw) {
  try { validateComponentModel(family, raw); } catch (error) { assert.ok(error instanceof ComponentModelError); return error.errors; }
  assert.fail('validation attendue en échec');
}

test('chaque famille du décor a un schéma documenté et un preset intégré neutre par choix', () => {
  assert.deepEqual(Object.keys(COMPONENT_FAMILIES), Object.keys(BUILTIN_DECOR_MODELS));
  for (const [family, spec] of Object.entries(COMPONENT_FAMILIES)) {
    assert.ok(spec.label && spec.description, family);
    assert.deepEqual(Object.keys(spec.presets), Object.keys(BUILTIN_DECOR_MODELS[family].choices));
    for (const [id, preset] of Object.entries(spec.presets)) {
      assert.equal(preset.base, id);
      assert.deepEqual(preset.params, {});
    }
    for (const [key, rule] of Object.entries(spec.params)) {
      assert.ok(rule.label && rule.help, `${family}.${key}`);
      assert.ok(['number', 'color', 'enum', 'bool'].includes(rule.type));
      assert.ok(validateParam(rule, rule.default), `${family}.${key} : défaut hors bornes`);
    }
    // Les paramètres déclarés comme lus par le rendu existent dans le schéma de la famille.
    for (const key of READ_BY_BUILDERS[family] ?? []) assert.ok(Object.hasOwn(spec.params, key), `${family}.${key} lu mais absent du schéma`);
  }
});

test('le décor intégré est inchangé : mêmes choix, même ordre, ids résolus vers eux-mêmes', () => {
  for (const [family, spec] of Object.entries(BUILTIN_DECOR_MODELS)) {
    assert.deepEqual(decorModels[family].choices, spec.choices);
    for (const id of Object.keys(spec.choices)) {
      const resolved = resolveComponent(family, id);
      assert.equal(resolved.base, id);
      assert.deepEqual(resolved.params, defaultParams(family));
      assert.equal(decorBase(family, id), id);
    }
  }
  const { decorParams, decorBaseParams, ...resolved } = resolveDecorSettings(defaults);
  assert.deepEqual(resolved, defaults);
  for (const family of Object.keys(decorParams)) assert.deepEqual(decorParams[family], defaultParams(family));
  const once = resolveDecorSettings(defaults);
  assert.equal(resolveDecorSettings(once), once);
});

test('un modèle valide est accepté et normalisé', () => {
  const data = validateComponentModel('hearthModel', valid);
  assert.equal(data.params.stoneTint, '#aa8866');
  assert.equal(validateComponentModel('hearthModel', { ...valid, params: undefined }).params, undefined);
  const text = serializeComponentModel('hearthModel', { params: { soot: true, width: 1.2 }, base: 'brick', name: { fr: 'X' }, id: 'x' });
  assert.deepEqual(Object.keys(JSON.parse(text)), ['id', 'name', 'base', 'params']);
  assert.deepEqual(Object.keys(JSON.parse(text).params), ['width', 'soot']);
});

test('la validation rejette chaque erreur avec un message en français', () => {
  const cases = {
    id: { ...valid, id: 'Cheminée' }, none: { ...valid, id: 'none' }, base: { ...valid, base: 'none' }, base2: { ...valid, base: 'tapers' },
    name: { ...valid, name: { fr: '' } }, markup: { ...valid, name: { fr: '<b>x</b>' } }, key: { ...valid, couleur: 'rouge' },
    unknown: { ...valid, params: { glow: 1 } }, range: { ...valid, params: { width: 5 } }, color: { ...valid, params: { stoneTint: 'rouge' } },
    bool: { ...valid, params: { soot: 'oui' } }
  };
  for (const [label, raw] of Object.entries(cases)) assert.equal(errorsOf('hearthModel', raw).length, 1, label);
  assert.equal(errorsOf('candleModel', { ...valid, base: 'pillars', params: { count: 2.5 } }).length, 1);
  assert.equal(errorsOf('rockModel', { ...valid, base: 'slate', params: { layout: 'rangés' } }).length, 1);
  assert.throws(() => validateComponentModel('sofaModel', valid), /famille/);
  assert.throws(() => validateComponentModel('hearthModel', { ...valid, id: 'a' }, { expectedId: 'b' }), /ne correspond pas/);
});

test('les personnalisés s’ajoutent avant « none », remplacent un intégré de même id, et les invalides sont écartés', () => {
  const errors = [];
  const merged = mergeComponentPresets([
    ['hearthModel', 'ma-cheminee', valid],
    ['hearthModel', 'granite', { id: 'granite', name: { fr: 'Granit clair' }, base: 'granite', params: { stoneTint: '#ffeedd' } }],
    ['hearthModel', 'casse', { id: 'casse', base: 'nope' }]
  ], { onError: (family, id) => errors.push(`${family}/${id}`) });
  assert.deepEqual(errors, ['hearthModel/casse']);
  const ids = merged.hearthModel.map(item => item.id);
  assert.deepEqual(ids.slice(-2), ['ma-cheminee', 'none']);
  assert.equal(ids[0], 'granite');
  assert.deepEqual(merged.hearthModel[0], { id: 'granite', name: { fr: 'Granit clair' }, base: 'granite', params: { stoneTint: '#ffeedd' }, builtin: true, custom: true });
  const resolved = resolveComponent('hearthModel', 'ma-cheminee', merged);
  assert.equal(resolved.base, 'brick');
  assert.equal(resolved.params.width, 1.2);
  assert.equal(resolved.params.height, 1);
  assert.equal(resolveComponent('hearthModel', 'inconnu', merged).id, 'granite');
});

test('les réglages acceptent les choix du décor et selectVariant suit la base', () => {
  for (const family of Object.keys(decorModels)) assert.equal(validateSettings({ [family]: 'inconnu' })[family], defaults[family]);
  const child = name => ({ name, visible: true });
  const group = { visible: true, children: [child('woven'), child('oval')] };
  selectVariant(group, 'oval');
  assert.deepEqual(group.children.map(c => c.visible), [false, true]);
  selectVariant(group, 'none');
  assert.equal(group.visible, false);
});

async function withServer(run) {
  const dir = await mkdtemp(join(tmpdir(), 'winterlight-components-'));
  const middleware = createEditorMiddleware({ dir });
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end('next'); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, path, body, headers = { 'X-Winterlight-Editor': '1' }) => fetch(base + path, {
    method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body
  });
  try { await run({ dir, call }); }
  finally { server.close(); await rm(dir, { recursive: true, force: true }); }
}

test('l’API de l’éditeur crée, liste, remplace et supprime des modèles de composants', () => withServer(async ({ dir, call }) => {
  const body = JSON.stringify(valid);
  assert.equal((await call('POST', '/__editor/components/hearthModel/ma-cheminee', body, {})).status, 403);
  assert.equal((await call('POST', '/__editor/components/hearthModel/ma-cheminee', body)).status, 201);
  assert.equal((await call('POST', '/__editor/components/hearthModel/ma-cheminee', body)).status, 409);
  assert.equal((await call('PUT', '/__editor/components/hearthModel/autre', body)).status, 400);
  assert.equal((await call('PUT', '/__editor/components/sofaModel/ma-cheminee', body)).status, 404);
  const bad = await call('PUT', '/__editor/components/hearthModel/ma-cheminee', JSON.stringify({ ...valid, params: { width: 9 } }));
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).details[0], /width/);
  const saved = JSON.parse(await readFile(join(dir, 'components/hearthModel/ma-cheminee.json'), 'utf8'));
  assert.equal(saved.params.stoneTint, '#aa8866');

  const granite = { id: 'granite', name: { fr: 'Granit clair' }, base: 'granite', params: { roughness: 1.4 } };
  assert.equal((await call('PUT', '/__editor/components/hearthModel/granite', JSON.stringify(granite))).status, 200);
  const list = await (await call('GET', '/__editor/components')).json();
  assert.deepEqual(Object.keys(list), Object.keys(COMPONENT_FAMILIES));
  const hearth = list.hearthModel;
  assert.ok(hearth.params.width.label);
  assert.deepEqual(hearth.presets.find(item => item.id === 'granite'), { ...granite, builtin: true, custom: true });
  assert.deepEqual(hearth.presets.find(item => item.id === 'ma-cheminee').builtin, false);
  assert.deepEqual(hearth.presets.find(item => item.id === 'brick'), { id: 'brick', name: { fr: 'Brique rouge' }, base: 'brick', params: {}, builtin: true, custom: false });

  assert.equal((await call('DELETE', '/__editor/components/hearthModel/brick')).status, 400);
  assert.equal((await call('DELETE', '/__editor/components/hearthModel/granite')).status, 200);
  assert.equal((await call('DELETE', '/__editor/components/hearthModel/ma-cheminee')).status, 200);
  assert.equal((await call('DELETE', '/__editor/components/hearthModel/ma-cheminee')).status, 404);
  assert.equal(existsSync(join(dir, 'components/hearthModel/granite.json')), false);
}));
