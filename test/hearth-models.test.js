import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BUILTIN_DECOR_MODELS, COMPONENT_FAMILIES, ComponentModelError, builtinBases, validateComponentModel, validateParam
} from '../src/component-models.js';

const NEW_CHOICES = {
  chalet: 'Pierre de chalet et linteau de bois',
  georgian: 'Manteau blanc mouluré',
  stove: 'Poêle en fonte noire',
  bakeoven: 'Briques et four à pain',
  concrete: 'Béton ciré moderne'
};

const ROOT = new URL('..', import.meta.url);

test('les cinq nouveaux modèles de cheminée sont des choix intégrés, avant « Sans cheminée »', () => {
  const choices = BUILTIN_DECOR_MODELS.hearthModel.choices;
  for (const [id, label] of Object.entries(NEW_CHOICES)) assert.equal(choices[id], label);
  const ids = Object.keys(choices);
  assert.equal(ids.at(-1), 'none');
  assert.ok(ids.indexOf('chalet') < ids.indexOf('none'));
  assert.ok(builtinBases('hearthModel').includes('stove'));
  // Chaque choix a un preset intégré (base = son id), comme les autres familles.
  for (const id of Object.keys(choices)) assert.equal(COMPONENT_FAMILIES.hearthModel.presets[id].base, id);
});

test('chaque nouveau libellé a une traduction sur huit colonnes (fr|en|es|de|it|pt|zh|ja)', () => {
  const lines = readFileSync(new URL('tools/i18n/24.psv', ROOT), 'utf8').split('\n').filter(Boolean);
  for (const label of Object.values(NEW_CHOICES)) {
    const line = lines.find(row => row.split('|')[0] === label);
    assert.ok(line, `libellé absent de 24.psv : ${label}`);
    assert.equal(line.split('|').length, 8, `8 colonnes attendues pour « ${label} »`);
    assert.ok(line.split('|').every(cell => cell.trim().length > 0), `cellule vide pour « ${label} »`);
  }
});

test('les paramètres de cheminée restent bornés, y compris pour les nouveaux modèles', () => {
  const schema = COMPONENT_FAMILIES.hearthModel.params;
  for (const key of ['width', 'height', 'depth', 'roughness', 'mantelThickness']) {
    assert.equal(validateParam(schema[key], schema[key].min), true, `${key} : minimum accepté`);
    assert.equal(validateParam(schema[key], schema[key].max), true, `${key} : maximum accepté`);
    assert.equal(validateParam(schema[key], schema[key].min - .01), false, `${key} : sous le minimum refusé`);
    assert.equal(validateParam(schema[key], schema[key].max + .01), false, `${key} : au-dessus du maximum refusé`);
  }
  assert.equal(validateParam(schema.soot, true), true);
  assert.equal(validateParam(schema.soot, 'oui'), false);
  assert.equal(validateParam(schema.stoneTint, '#A0B0C0'), true);
  assert.equal(validateParam(schema.stoneTint, 'bleu'), false);
});

test('un modèle personnalisé peut partir d’un nouveau modèle ; une base inconnue est refusée', () => {
  const data = validateComponentModel('hearthModel', { id: 'poele-noir-large', name: { fr: 'Poêle large' }, base: 'stove', params: { width: 1.2, soot: true } });
  assert.equal(data.base, 'stove');
  assert.deepEqual(data.params, { width: 1.2, soot: true });
  assert.throws(() => validateComponentModel('hearthModel', { id: 'poele-faux', name: { fr: 'Faux' }, base: 'inconnu' }), ComponentModelError);
  assert.throws(() => validateComponentModel('hearthModel', { id: 'poele-faux', name: { fr: 'Faux' }, base: 'none' }), ComponentModelError);
});
