import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_DECOR_MODELS, COMPONENT_FAMILIES, defaultParams, validateParam } from '../src/component-models.js';
import { decorBase, decorModels } from '../src/decor-models.js';
import { TREE_STAND_CHOICES, createTreeStand, resolveTreeStand } from '../src/tree-stands.js';
import { defaults, validateSettings } from '../src/settings.js';

const family = 'treeStandModel';

test('les choix du pied correspondent aux pieds géométriques et à la famille du décor', () => {
  const choices = Object.keys(BUILTIN_DECOR_MODELS[family].choices);
  assert.deepEqual(choices, ['auto', 'bowl', 'log', 'bucket', 'crossstand', 'crate', 'basket', 'pedestal', 'none']);
  assert.deepEqual([...TREE_STAND_CHOICES].sort(), [...choices].sort());
  assert.deepEqual(BUILTIN_DECOR_MODELS[family].scenes, ['fireplace', 'tree']);
  assert.deepEqual(Object.keys(COMPONENT_FAMILIES[family].presets).sort(), [...choices].sort());
});

test('le pied est enregistré comme famille du décor, avec le premier choix par défaut', () => {
  assert.ok(decorModels[family]);
  assert.equal(defaults[family], 'auto');
  assert.equal(decorBase(family, 'none'), 'none');
  assert.equal(decorBase(family, 'bucket'), 'bucket');
});

test('les paramètres du pied sont typés et leurs valeurs par défaut sont neutres', () => {
  assert.deepEqual(defaultParams(family), { scale: 1, tint: '#ffffff', skirt: false, skirtTint: '#ffffff' });
  const params = COMPONENT_FAMILIES[family].params;
  assert.ok(validateParam(params.scale, 1.2));
  assert.ok(!validateParam(params.scale, 3));
  assert.ok(validateParam(params.tint, '#a0b0c0'));
  assert.ok(!validateParam(params.tint, 'rouge'));
  assert.ok(validateParam(params.skirt, true));
  assert.ok(!validateParam(params.skirt, 'oui'));
  assert.ok(validateParam(params.skirtTint, '#102030'));
});

test('un choix inconnu revient au pied par défaut dans les réglages', () => {
  assert.equal(validateSettings({ [family]: 'inconnu' })[family], 'auto');
  for (const choice of TREE_STAND_CHOICES) assert.equal(validateSettings({ [family]: choice })[family], choice);
});

test('« auto » rend le pied d’origine de chaque modèle de sapin, jupe comprise', () => {
  assert.deepEqual(resolveTreeStand('auto', 'wood'), { id: 'log', skirt: true });
  assert.deepEqual(resolveTreeStand('auto', 'pot'), { id: 'bucket', skirt: true });
  assert.deepEqual(resolveTreeStand('auto', 'stand'), { id: 'legs', skirt: true });
  assert.deepEqual(resolveTreeStand('auto', 'basket'), { id: 'basket', skirt: true });
  assert.deepEqual(resolveTreeStand('crate', 'wood'), { id: 'crate', skirt: null });
  assert.throws(() => createTreeStand('auto', { textures: {} }), RangeError);
});

test('un pied inconnu est refusé par la construction', () => {
  assert.throws(() => createTreeStand('inconnu', { textures: {} }), RangeError);
  assert.equal(createTreeStand('none', { textures: {} }).children.length, 0);
});
