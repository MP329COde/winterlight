import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ELEMENT_TYPES, createSceneData, validateSceneData } from '../src/scene-data.js';
import { READY_CATEGORIES, readyModels, searchModels } from '../src/ready-models.js';
import { MODEL_EFFECTS, paramActs } from '../src/model-effects.js';
import { TREE_MODELS } from '../src/tree-models.js';
import { signature } from '../tools/model_effects.mjs';

const trees = TREE_MODELS.map(({ id, label, interior }) => ({ id, label, interior }));
const models = readyModels(trees);

test('catalogue : identifiants uniques, catégories connues et bien remplies', () => {
  assert.equal(new Set(models.map(model => model.id)).size, models.length);
  assert.equal(new Set(models.map(model => `${model.category}|${model.label}|${model.look}`)).size, models.length);
  for (const category of Object.keys(READY_CATEGORIES)) {
    const count = models.filter(model => model.category === category).length;
    assert.ok(count >= (category === 'trees' ? trees.length : 70), `${category} : ${count}`);
  }
  assert.ok(models.every(model => READY_CATEGORIES[model.category]));
});

test('catalogue : chaque modèle est un élément de scène valide, sans réglage inconnu', () => {
  const elements = models.map(({ id, type, params }) => {
    for (const key of Object.keys(params)) assert.ok(ELEMENT_TYPES[type].params[key], `${id} : ${key}`);
    return { id: id.slice(0, 60), type, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], params: { ...ELEMENT_TYPES[type].defaults, ...params } };
  });
  for (const element of elements) {
    const scene = createSceneData({ id: 'essai', label: 'Essai' });
    const read = validateSceneData({ ...scene, elements: [{ ...element, id: 'e' }] });
    assert.deepEqual(read.elements[0].params, element.params);
  }
});

test('catalogue : deux finitions d’une même forme donnent deux objets réellement différents', () => {
  const seen = new Map();
  for (const { id, type, params } of models.filter(model => MODEL_EFFECTS[model.type] && model.type !== 'present')) {
    const look = `${type}${signature(type, { ...ELEMENT_TYPES[type].defaults, ...params })}`;
    assert.ok(!seen.has(look), `${id} identique à ${seen.get(look)}`);
    seen.set(look, id);
  }
});

test('réglages utiles : tous les modèles sont relevés', () => {
  for (const [type, items] of Object.entries(MODEL_EFFECTS)) assert.deepEqual(Object.keys(items).sort(), [...ELEMENT_TYPES[type].params.item.values].sort());
  assert.equal(paramActs('garden', { item: 'igloo' }, 'wood'), false);
  assert.equal(paramActs('garden', { item: 'igloo' }, 'snow'), true);
  assert.equal(paramActs('snowman', {}, 'scarf'), true);
});

test('recherche : accents et majuscules ignorés, langue affichée comprise', () => {
  assert.ok(searchModels(models, 'CHENE porte').length >= 10);
  assert.ok(searchModels(models, 'casse-noisette bleu').length >= 1);
  assert.equal(searchModels(models, 'zzz').length, 0);
  const english = { Cadeaux: 'Gifts', Portes: 'Doors' };
  assert.ok(searchModels(models, 'doors', text => english[text] ?? text).length >= 100);
});

test('catalogue : chaque nom, finition et catégorie est traduit', () => {
  const words = new Set([...Object.values(READY_CATEGORIES), ...models.filter(model => !['trees', 'decorated'].includes(model.category)).flatMap(model => [model.label, model.look])].filter(Boolean));
  for (const language of ['en', 'es', 'de', 'it', 'pt', 'zh', 'ja']) {
    const dictionary = JSON.parse(readFileSync(new URL(`../src/locales/${language}.json`, import.meta.url), 'utf8'));
    assert.deepEqual([...words].filter(word => !dictionary[word]), [], language);
  }
});
