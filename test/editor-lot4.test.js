import test from 'node:test';
import assert from 'node:assert/strict';
import { alignMoves, distributeMoves, groupMembers, pasteCopies, readClipboard, recipeFromElements, writeClipboard } from '../src/editor/arrange.js';
import { createSceneData, validateSceneData, ELEMENT_TYPES } from '../src/scene-data.js';
import { validateRecipe } from '../src/model-parts.js';

const box = (id, x, size = 1) => ({ id, position: [x, 0, 0], min: [x - size / 2, 0, -.5], max: [x + size / 2, size, .5] });
const element = (id, extra = {}) => ({ id, type: 'primitive', position: [0, .5, 0], rotation: [0, 0, 0], scale: [1, 1, 1], params: { ...ELEMENT_TYPES.primitive.defaults }, ...extra });

test('copier puis coller : identifiants libres, décalage, groupe renouvelé, verrou retiré', () => {
  const map = new Map(), storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  assert.deepEqual(readClipboard(storage), []);
  const scene = [element('a', { group: 'groupe', locked: true }), element('b', { group: 'groupe' })];
  writeClipboard(storage, scene);
  const copies = pasteCopies(scene, readClipboard(storage));
  assert.deepEqual(copies.map(c => c.id), ['a-2', 'b-2']);
  assert.equal(copies[0].position[0], .4);
  assert.equal(copies[0].group, copies[1].group);
  assert.notEqual(copies[0].group, 'groupe');
  assert.equal(copies[0].locked, undefined);
  // Autre scène : la place est libre, rien n'est décalé.
  assert.equal(pasteCopies([], readClipboard(storage))[0].position[0], 0);
  assert.deepEqual(groupMembers(scene, 'b'), ['a', 'b']);
});

test('aligner à gauche et répartir les centres', () => {
  assert.deepEqual(alignMoves([box('a', 0), box('b', 3, 2)], 'x', 'min'), { a: [0, 0, 0], b: [.5, 0, 0] });
  assert.equal(distributeMoves([box('a', 0), box('b', 1), box('c', 4)], 'x').b[0], 2);
});

test('verrou et groupe sont gardés par la scène', () => {
  const doc = createSceneData({ id: 'essai', base: 'empty' });
  doc.elements = [element('a', { locked: true, group: 'groupe' })];
  const [clean] = validateSceneData(doc).elements;
  assert.equal(clean.locked, true);
  assert.equal(clean.group, 'groupe');
});

test('les formes simples deviennent un objet valide, posé sur son pied', () => {
  const recipe = recipeFromElements([element('a'), element('b', { position: [2, 1.5, 0] })], { id: 'objet', name: 'Mon objet' });
  const clean = validateRecipe(recipe);
  assert.deepEqual(clean.parts.map(p => p.position), [[-1, .5, 0], [1, 1.5, 0]]);
  assert.equal(recipeFromElements([{ type: 'gift' }], { id: 'x', name: 'x' }), null);
});
