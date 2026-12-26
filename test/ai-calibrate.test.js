import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calibrate, rasterIds } from '../src/ai/calibrate.js';

const camera = { position: [0, 1, 0], target: [0, 1, -10], fov: 50 };
const wall = (material, z) => ({ material, front: [[0, 0], [1, 0], [1, 1], [0, 1]], verts: [[-2, 0, z], [2, 0, z], [2, 2, z], [-2, 2, z], [-2, 0, z - .1], [2, 0, z - .1], [2, 2, z - .1], [-2, 2, z - .1]] });
const image = (width, height, rgb) => ({ width, height, data: Uint8Array.from({ length: width * height * 3 }, (_, i) => rgb[i % 3]) });

test('la surface la plus proche l’emporte', () => {
  const ids = rasterIds([wall('a', -8), wall('b', -5)], ['a', 'b'], camera, 64, 36);
  assert.equal(ids[18 * 64 + 32], 2);
});

test('une teinte trop claire est rapprochée de la photo', () => {
  const made = { meshes: [wall('a', -5)], textures: { a: { kind: 'boards', color: '#c0a080', count: 4 } }, camera };
  const next = calibrate(made, image(64, 36, [60, 40, 30]), image(64, 36, [180, 150, 120]));
  assert.ok(parseInt(next.a.color.slice(1, 3), 16) < 0xc0);
  assert.equal(next.a.kind, 'boards');
});
