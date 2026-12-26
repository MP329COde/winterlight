import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMPONENT_FAMILIES } from '../src/component-models.js';
import {
  TREES_ENTRY, WORKSHOP_CATEGORIES, groupWorkshopEntries, normalizeSearch, workshopEntries
} from '../src/editor/workshop-index.js';

const labels = Object.fromEntries(Object.entries(COMPONENT_FAMILIES).map(([family, spec]) => [family, spec.label]));
const entries = workshopEntries(labels, { treesLabel: 'Sapins' });
const idsOf = groups => groups.flatMap(group => group.items.map(item => item.id));

test('chaque famille de COMPONENT_FAMILIES apparaît dans l’atelier, une seule fois', () => {
  const ids = entries.map(entry => entry.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const family of Object.keys(COMPONENT_FAMILIES)) assert.ok(ids.includes(family), `${family} absente de l’atelier`);
  assert.ok(ids.includes(TREES_ENTRY), 'l’atelier des sapins est absent');
});

test('toutes les familles ont une catégorie connue (aucune dans « Autres »)', () => {
  for (const entry of entries) assert.ok(WORKSHOP_CATEGORIES.includes(entry.category), `${entry.id} : ${entry.category}`);
});

test('familles récentes présentes : sol, murs, plinthes, pied de sapin', () => {
  const byId = Object.fromEntries(entries.map(entry => [entry.id, entry]));
  assert.equal(byId.treeStandModel.category, 'Sapin');
  assert.equal(byId.floorModel.category, 'Pièce');
  assert.equal(byId.wallModel.category, 'Pièce');
  assert.equal(byId.baseboardModel.category, 'Pièce');
});

test('groupes dans l’ordre des catégories, vides omis', () => {
  const groups = groupWorkshopEntries(entries);
  assert.deepEqual(groups.map(group => group.category), WORKSHOP_CATEGORIES);
  assert.equal(idsOf(groups).length, entries.length);
});

test('recherche insensible aux accents et à la casse', () => {
  assert.equal(normalizeSearch('  Cheminée  Éclairage '), 'cheminee eclairage');
  const ids = idsOf(groupWorkshopEntries(entries, 'CHEMINEE'));
  assert.ok(ids.includes('hearthModel'));
  assert.ok(!ids.includes('wallModel'));
});

test('recherche par plusieurs mots (tous doivent correspondre)', () => {
  assert.deepEqual(idsOf(groupWorkshopEntries(entries, 'sapin pied')), ['treeStandModel']);
  assert.deepEqual(idsOf(groupWorkshopEntries(entries, 'sapin')).sort(), [TREES_ENTRY, 'treeStandModel', 'treeTrimModel', 'treeGarlandModel', 'treeTopperModel'].sort());
});

test('recherche sans résultat et requête vide', () => {
  assert.deepEqual(groupWorkshopEntries(entries, 'zzqx'), []);
  assert.equal(idsOf(groupWorkshopEntries(entries, '   ')).length, entries.length);
});

test('famille inconnue rangée dans « Autres » sans perdre d’entrée', () => {
  const extra = workshopEntries({ ...labels, mysteryModel: 'Mystère' });
  const groups = groupWorkshopEntries(extra, 'mystere');
  assert.deepEqual(groups.map(group => group.category), ['Autres']);
});
