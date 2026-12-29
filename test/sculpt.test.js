import test from 'node:test';
import assert from 'node:assert/strict';
import { sculptPoints } from '../src/editor/sculpt.js';

test('sculpter : ajouter, reprendre la bosse voisine, creuser jusqu’à l’effacer', () => {
  let points = sculptPoints([], 1, 1, .5, 2);
  points = sculptPoints(points, 1.2, 1, .25, 2);
  assert.deepEqual(points, [[1, 1, .75]]);
  assert.deepEqual(sculptPoints(points, 1, 1, -1, 2), []);
  assert.deepEqual(sculptPoints([], 0, 0, -.5, 2), []);
});
