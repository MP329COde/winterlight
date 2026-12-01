import { test } from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../src/tree-catalog.json' with { type: 'json' };
import { BUILTIN_TREE_DEFINITIONS, TREE_NUMBERS, TREE_ID_MAX, buildTreeModel, validateTreeModel } from '../src/tree-model-data.js';
import { TREE_MODELS } from '../src/tree-models.js';

// Modèles ajoutés pour les sapins d'intérieur : identifiants, noms, couleurs et bornes.
const NEW_IDS = [
  'sapin-scandinave', 'nordmann-dense', 'epicea-branches-retombantes', 'pin-etages-espaces', 'sapin-givre-blanc',
  'petit-sapin-de-table', 'sapin-artificiel-regulier', 'sapin-penche-campagne', 'arbre-etages-nuages', 'sapin-tordu-montagne'
];

test('chaque modèle du catalogue a un identifiant unique, un nom français et une case dans l’atlas', () => {
  const ids = catalog.models.map(model => model.id);
  assert.equal(new Set(ids).size, ids.length, 'identifiants dupliqués');
  assert.ok(ids.every(id => id.length <= TREE_ID_MAX && /^[a-z0-9-]+$/.test(id)), 'identifiant invalide');
  assert.ok(catalog.models.length <= catalog.columns * catalog.rows, 'plus de modèles que de cases dans l’atlas');
  for (const model of catalog.models) {
    assert.ok(model.label.trim().length > 0 && model.label.length <= 80, model.id);
    assert.equal(model.profile.length, 17, `${model.id} : 17 rayons attendus`);
    assert.ok(model.profile.every(r => r >= 0 && r <= 1) && model.profile.some(r => r > 0), model.id);
    assert.ok(model.tint.length === 3 && model.tint.every(c => c >= 0 && c <= 1) && model.tint[1] > 0, model.id);
  }
});

test('les nouveaux modèles sont présents, valides et dans les bornes des paramètres', () => {
  const byId = new Map(BUILTIN_TREE_DEFINITIONS.map(def => [def.id, def]));
  for (const id of NEW_IDS) {
    const def = byId.get(id);
    assert.ok(def, `${id} absent des modèles intégrés`);
    assert.doesNotThrow(() => validateTreeModel(def, { expectedId: id }), id);
    for (const [key, rule] of Object.entries(TREE_NUMBERS)) {
      const value = def[key];
      if (value === undefined) continue;
      assert.ok(value >= rule.min && value <= rule.max, `${id}.${key} hors bornes`);
    }
    assert.ok(def.name.fr.length > 0 && def.name.fr.length <= 80, id);
  }
});

test('les nouveaux modèles couvrent les familles de couleurs demandées (vert profond, vert-bleu, vert vif, givré)', () => {
  const tints = NEW_IDS.map(id => catalog.models.find(model => model.id === id).tint);
  assert.ok(tints.some(([r, g, b]) => g > .3 && g < .4 && b < .25), 'vert profond');
  assert.ok(tints.some(([r, g, b]) => b > .25 && b < .32 && g > .33), 'vert-bleu');
  assert.ok(tints.some(([r, g, b]) => g >= .44 && b < .3), 'vert vif');
  assert.ok(tints.some(([r, g, b]) => r > .45 && g > .5 && b > .45), 'givré');
});

test('les nouveaux modèles ont un nombre d’étages et une retombée variés', () => {
  const defs = NEW_IDS.map(id => BUILTIN_TREE_DEFINITIONS.find(def => def.id === id));
  assert.ok(new Set(defs.map(def => def.tiers)).size >= 6, 'étages trop semblables');
  assert.ok(Math.max(...defs.map(def => def.droop)) - Math.min(...defs.map(def => def.droop)) > .4, 'retombées trop semblables');
  assert.ok(defs.some(def => def.height < 1), 'un modèle de petite taille (sapin de table)');
  assert.ok(defs.some(def => def.frosted), 'un modèle givré');
});

test('les paramètres optionnels par arbre (taille, largeur, densité, fût) sont rendus', () => {
  const table = TREE_MODELS.find(model => model.id === 'petit-sapin-de-table');
  assert.equal(table.height, .6);
  const nuages = TREE_MODELS.find(model => model.id === 'arbre-etages-nuages');
  assert.equal(nuages.trunkHeight, .1);
  assert.equal(TREE_MODELS.find(model => model.id === 'nordmann-dense').branchDensity, 1.35);
  assert.equal(buildTreeModel({ ...BUILTIN_TREE_DEFINITIONS[0], height: undefined }).height, 1);
  assert.throws(() => validateTreeModel({ ...BUILTIN_TREE_DEFINITIONS[0], height: 1.3 }, { expectedId: 'nordmann' }), /height/);
});
