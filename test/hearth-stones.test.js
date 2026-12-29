import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHearthSlab, buildHearthStones } from '../src/hearth-stones.js';

test('les moellons sont déterministes, bornés, et laissent l’ouverture du foyer libre', () => {
  for (const options of [{}, { palette: 'chalet', lintel: 'beam' }]) {
    const geometry = buildHearthStones(options), p = geometry.attributes.position;
    assert.deepEqual(p.array, buildHearthStones(options).attributes.position.array);
    assert.ok(geometry.index.count / 3 <= 80000, `${geometry.index.count / 3} triangles`);
    assert.ok(p.array.every(Number.isFinite));
    for (let i = 0; i < p.count; i++) {
      assert.ok(p.getZ(i) < -2.4, 'rien ne dépasse vers les chaussettes');
      if (p.getY(i) < 2.1) assert.ok(Math.abs(p.getX(i)) > .98, 'ouverture rétrécie');
    }
  }
});

test('la dalle garde son dessus à y = 0,14 (chat, tasse)', () => {
  const geometry = buildHearthSlab();
  geometry.computeBoundingBox();
  assert.ok(Math.abs(geometry.boundingBox.max.y - .14) < .006);
});
