import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCompareState, setHeld, isShowingBefore, compareLabel, snapshotScene, sceneToShow, needsRebuild } from '../src/editor/compare.js';

test('état initial : après, rien de maintenu', () => {
  const state = createCompareState();
  assert.equal(isShowingBefore(state), false);
  assert.equal(compareLabel(state), 'after');
});

test('maintenir B affiche l’avant, relâcher revient à l’après', () => {
  let state = setHeld(createCompareState(), true);
  assert.equal(compareLabel(state), 'before');
  state = setHeld(state, false);
  assert.equal(compareLabel(state), 'after');
});

test('les états sont immuables et setHeld identique renvoie le même objet', () => {
  const start = createCompareState();
  const held = setHeld(start, true);
  assert.notEqual(held, start);
  assert.equal(start.held, false);
  assert.equal(setHeld(start, false), start);
  assert.throws(() => { start.held = true; });
});

test('l’instantané est une copie profonde (pas de fuite vers le document)', () => {
  const saved = { id: 'fireplace', elements: [{ id: 'a', position: [1, 0, 2] }] };
  const copy = snapshotScene(saved);
  copy.elements[0].position[0] = 9;
  assert.equal(saved.elements[0].position[0], 1);
  assert.equal(snapshotScene(null), null);
});

test('sceneToShow : avant = copie de l’enregistré, après = document courant', () => {
  const saved = { id: 's', elements: [] };
  const current = { id: 's', elements: [{ id: 'x' }] };
  assert.equal(sceneToShow(createCompareState(), { saved, current }), current);
  const before = sceneToShow(setHeld(createCompareState(), true), { saved, current });
  assert.deepEqual(before, saved);
  assert.notEqual(before, saved);
  assert.deepEqual(current.elements, [{ id: 'x' }]);
});

test('après relâchement, aucun état résiduel', () => {
  const state = setHeld(setHeld(createCompareState(), true), false);
  assert.deepEqual({ ...state }, { held: false });
});

test('needsRebuild : seul un changement de sapins retirés reconstruit la scène', () => {
  assert.equal(needsRebuild({}, { hiddenBase: [] }), false);
  assert.equal(needsRebuild({ hiddenBase: ['a'] }, { hiddenBase: [] }), true);
  assert.equal(needsRebuild({ elements: [1] }, { elements: [] }), false);
});
