import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCompareState, setHeld, isShowingBefore, compareLabel, snapshotScene, sceneToShow, needsRebuild, createSplitState, isSplitOn, setSplitOn, setCursor, cursorFromPointer, splitClip, isReadOnly } from '../src/editor/compare.js';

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

test('mode curseur : désactivé au départ, curseur au milieu à l’activation', () => {
  const start = createSplitState();
  assert.equal(isSplitOn(start), false);
  const on = setSplitOn(start, true);
  assert.equal(isSplitOn(on), true);
  assert.equal(on.cursor, 0.5);
  assert.equal(setSplitOn(on, true), on);
  assert.equal(setSplitOn(setCursor(on, 0.2), false).on, false);
  assert.throws(() => { on.cursor = 0.9; });
});

test('setCursor borne la position entre 0 et 1 et ignore les valeurs non numériques', () => {
  const state = createSplitState();
  assert.equal(setCursor(state, -3).cursor, 0);
  assert.equal(setCursor(state, 7).cursor, 1);
  assert.equal(setCursor(state, 0.25).cursor, 0.25);
  assert.equal(setCursor(state, NaN), state);
  assert.equal(setCursor(state, 0.5), state);
});

test('cursorFromPointer : proportion bornée de la zone, zone vide au milieu', () => {
  assert.equal(cursorFromPointer(150, 100, 200), 0.25);
  assert.equal(cursorFromPointer(0, 100, 200), 0);
  assert.equal(cursorFromPointer(999, 100, 200), 1);
  assert.equal(cursorFromPointer(150, 100, 0), 0.5);
});

test('splitClip : ne garde que la gauche jusqu’au curseur, bornée', () => {
  assert.equal(splitClip(0.5), 'inset(0 50.00% 0 0)');
  assert.equal(splitClip(0), 'inset(0 100.00% 0 0)');
  assert.equal(splitClip(2), 'inset(0 0.00% 0 0)');
});

test('lecture seule : avant affiché ou mode curseur actif', () => {
  const compare = createCompareState();
  const split = createSplitState();
  assert.equal(isReadOnly(compare, split), false);
  assert.equal(isReadOnly(setHeld(compare, true), split), true);
  assert.equal(isReadOnly(compare, setSplitOn(split, true)), true);
});
