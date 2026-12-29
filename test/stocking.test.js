import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildStocking } from '../src/props-festive.js';
import { COLUMNS, ROWS, stitchTone } from '../src/stocking.js';

const build = (id, params = {}) => buildStocking({ id, params: { height: .66, color: '#8f1620', cuffColor: '#fff6e6', pattern: 'plain', ...params } });
const read = item => {
  const parts = []; let triangles = 0;
  item.object.traverse(mesh => { if (mesh.isMesh) { parts.push(mesh.geometry.attributes); triangles += (mesh.geometry.index ?? mesh.geometry.attributes.position).count / 3; } });
  return { parts, triangles, box: new THREE.Box3().setFromObject(item.object) };
};

test('chaussette : volume suspendu sous son accroche, dans le budget de triangles, normales valides', () => {
  for (const height of [.2, .66, 1.2]) {
    const item = build('a', { height }), { parts, triangles, box } = read(item);
    assert.ok(triangles <= 25000, `${triangles} triangles`);
    for (const { normal } of parts) for (let i = 0; i < normal.count; i++) {
      const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
      assert.ok(Math.abs(length - 1) < .01, `normale ${length}`);
    }
    const size = box.getSize(new THREE.Vector3()).divideScalar(height);
    assert.ok(size.y > .95 && size.y < 1.25 && size.x > .65 && size.x < .95 && size.z > .16 && size.z < .45, size.toArray().join(' '));
    assert.ok(box.max.y < .12 * height);
    item.dispose();
  }
});

test('chaussette : mêmes identifiant et réglages, même objet ; un autre identifiant, une autre forme', () => {
  const shape = id => { const item = build(id), out = read(item).parts[0].position.array.slice(); item.dispose(); return out; };
  const first = shape('chaussette-1');
  assert.deepEqual(first, shape('chaussette-1'));
  const other = shape('chaussette-2');
  assert.ok(first.some((value, i) => Math.abs(value - other[i]) > .005));
});

test('chaussette : motifs tricotés dans la maille, uni sans motif', () => {
  const count = pattern => { let n = 0; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLUMNS; c++) n += stitchTone(pattern, c, r, 3) === 1; return n / ROWS / COLUMNS; };
  assert.equal(count('plain'), 0);
  assert.ok(count('striped') > .2 && count('striped') < .5);
  for (const pattern of ['dotted', 'flake']) assert.ok(count(pattern) > .02 && count(pattern) < .2, pattern);
});
