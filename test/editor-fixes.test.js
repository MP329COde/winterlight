import test from 'node:test';
import assert from 'node:assert/strict';
import { freeSpot } from '../src/editor/free-spot.js';
import { isTextEntry, takesLetters } from '../src/editor/typing.js';

test('une liste ou un curseur ne bloquent pas Annuler', () => {
  assert.equal(isTextEntry({ tagName: 'SELECT' }), false);
  assert.equal(isTextEntry({ tagName: 'INPUT', type: 'range' }), false);
  assert.equal(isTextEntry({ tagName: 'INPUT', type: 'number' }), true);
  assert.equal(takesLetters({ tagName: 'SELECT' }), true);
});

test('un nouvel élément ne se pose pas dans un autre', () => {
  assert.deepEqual(freeSpot([0, 0], []), [0, 0]);
  const tree = { minX: -.8, maxX: .8, minZ: -.8, maxZ: .8 };
  const [x, z] = freeSpot([0, 0], [tree]);
  assert.ok(x > 1.05 && z === 0, `${x}, ${z}`);
});
