import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync, readdirSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ELEMENT_TYPES, cleanElementParams, createSceneData, validateSceneData } from '../src/scene-data.js';
import { ELEMENT_RELEASES, FEATURE_RELEASES, ITEM_RELEASES, RELEASE, applyReleaseGate, elementLocked, elementRelease, featureReleased, released } from '../src/release-gate.js';

const root = new URL('../', import.meta.url);
const json = path => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const list = dir => existsSync(new URL(dir, root)) ? readdirSync(new URL(dir, root)) : [];

test('l’application ne porte jamais une version plus récente que son verrou', () => {
  assert.ok(released(json('package.json').version, RELEASE));
});

test('chaque type d’élément a une seule version cible', () => {
  const all = Object.values(ELEMENT_RELEASES).flat();
  assert.equal(new Set(all).size, all.length);
  for (const type of Object.keys(ELEMENT_TYPES)) assert.ok(elementRelease(type), `${type} : version cible à indiquer dans src/release-gate.js`);
});

test('les versions se comparent par nombre, et une nouveauté sans version reste cachée', () => {
  assert.ok(released('0.6', '0.10')); assert.ok(!released('0.10', '0.9')); assert.ok(!released(undefined, '0.9')); assert.ok(released(undefined, null));
  for (const id of Object.keys(FEATURE_RELEASES)) assert.ok(featureReleased(id, null) && !featureReleased(id, '0.5'));
});

test('le verrou retire les types et variantes à venir', () => {
  const item = values => ({ params: { item: { values } } });
  const late = ITEM_RELEASES.garden['1.0'][0];
  const table = applyReleaseGate({ gift: {}, bench: {}, garden: item(['gate', late]), icelake: {} }, '0.8');
  assert.deepEqual(Object.keys(table), ['gift', 'bench', 'garden']);
  assert.deepEqual(table.garden.params.item.values, ['gate']);
  assert.deepEqual(applyReleaseGate({ garden: item([late]) }, null).garden.params.item.values, [late]);
});

test('un élément à venir trouvé dans une scène est ignoré, sans la rendre invalide', { skip: RELEASE === null }, () => {
  const locked = Object.values(ELEMENT_RELEASES).flat().find(type => elementLocked(type));
  const place = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], params: {} };
  const data = { ...createSceneData({ id: 'essai', label: 'Essai' }), elements: [{ id: 'a', type: locked, ...place }, { id: 'b', type: 'candle', ...place }] };
  assert.deepEqual(validateSceneData(data).elements.map(element => element.id), ['b']);
  assert.deepEqual(cleanElementParams(locked, { size: 2 }), {});
  assert.throws(() => validateSceneData({ ...data, elements: [{ id: 'a', type: 'inconnu', ...place }] }), /type inconnu/);
});

test('les fonds livrés n’utilisent que des éléments sortis, et des modèles présents', () => {
  const used = new Set();
  for (const file of list('content/scenes/').filter(name => name.endsWith('.json'))) {
    const data = json(`content/scenes/${file}`);
    for (const element of data.elements ?? []) {
      assert.ok(!elementLocked(element.type), `${file} : « ${element.type} » sort en ${elementRelease(element.type)}`);
      if (element.type !== 'model') continue;
      assert.ok(existsSync(new URL(element.model, root)), `${file} : ${element.model} absent`);
      used.add(element.model.split('/').pop());
    }
  }
  // Les modèles embarqués (liste de src/scene-overlay.js) sont exactement ceux que les fonds citent.
  const overlay = readFileSync(new URL('src/scene-overlay.js', root), 'utf8');
  const patterns = overlay.match(/import\.meta\.glob\(\[([\s\S]*?)\]/)[1].match(/!?\/content\/models\/[^']+/g);
  const shipped = new Set();
  for (const pattern of patterns) {
    const names = globSync(pattern.replace(/^!?\//, ''), { cwd: fileURLToPath(root) }).map(path => basename(path));
    for (const name of names) pattern.startsWith('!') ? shipped.delete(name) : shipped.add(name);
  }
  assert.deepEqual([...shipped].sort(), [...used].sort());
});

test('chaque réglage d’un élément sorti a un libellé, une aide et une valeur par défaut valide', () => {
  for (const type of ELEMENT_RELEASES['0.6']) {
    const spec = ELEMENT_TYPES[type];
    for (const key of Object.keys(spec.params)) {
      assert.ok(spec.labels?.[key], `${type}.${key} : libellé`); assert.ok(spec.help?.[key], `${type}.${key} : aide`);
    }
    assert.deepEqual(Object.keys(cleanElementParams(type, spec.defaults)).sort(), Object.keys(spec.defaults).sort(), type);
  }
});

test('chaque verrou de fonction est lu quelque part', () => {
  const sources = ['src/app.js', 'src/library-panel.js', 'src/editor/main.js'].map(path => readFileSync(new URL(path, root), 'utf8')).join('\n');
  for (const id of Object.keys(FEATURE_RELEASES)) assert.match(sources, new RegExp(`'${id}'`), `verrou « ${id} » déclaré mais jamais lu`);
});
