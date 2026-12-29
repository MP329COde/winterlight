import assert from 'node:assert/strict';
import { test } from 'node:test';
import { facadePoint } from '../src/editor/house-pick.js';

const plan = { blocks: [{ id: 'v1', x: 0, z: 0, width: 6, depth: 4, height: 3 }] };
const aim = (from, to) => facadePoint(plan, from, { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z });

test('le rayon donne la façade et la position, vue de dehors', () => {
  assert.deepEqual(aim({ x: 1, y: 1.5, z: 9 }, { x: 1, y: 1.5, z: 0 }), { block: 'v1', face: 'front', x: 1, y: 1.5 });
  assert.deepEqual(aim({ x: 1, y: 1, z: -9 }, { x: 1, y: 1, z: 0 }), { block: 'v1', face: 'back', x: -1, y: 1 });
  assert.deepEqual(aim({ x: 9, y: 1, z: 1 }, { x: 0, y: 1, z: 1 }), { block: 'v1', face: 'right', x: -1, y: 1 });
  assert.deepEqual(aim({ x: -9, y: 1, z: 1 }, { x: 0, y: 1, z: 1 }), { block: 'v1', face: 'left', x: 1, y: 1 });
  assert.equal(aim({ x: 9, y: 1, z: 9 }, { x: 9, y: 1, z: 0 }), null);
});
