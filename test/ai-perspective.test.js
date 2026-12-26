import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solvePerspective } from '../src/ai/perspective.js';
import { detectSegments } from '../src/ai/segments.js';

test('perspective : focale et angle retrouvés depuis les arêtes d’un bâtiment vu de biais', () => {
  const focal = 1000, width = 1344, height = 756, yaw = 35 * Math.PI / 180;
  const project = ([x, y, z]) => [width / 2 + focal * x / z, height / 2 - focal * y / z];
  const along = [Math.cos(yaw), 0, Math.sin(yaw)], across = [-Math.sin(yaw), 0, Math.cos(yaw)];
  const edge = (way, start) => [project(start), project(start.map((v, i) => v + way[i] * 4))];
  const segments = [-1, .5, 2, 3].flatMap(y => [edge(along, [-3, y, 14]), edge(across, [-1, y, 12])]);
  const found = solvePerspective(segments, width, height);
  assert.ok(Math.abs(found.focal - focal) < 5);
  assert.deepEqual(found.yaw.map(Math.round).sort(), [35, 55]);
  assert.ok(Math.abs(found.horizon - height / 2) < 2);
});

test('segments : les bords d’un rectangle clair sont retrouvés', () => {
  const width = 200, height = 120, data = new Uint8Array(width * height).fill(30);
  for (let y = 30; y < 90; y++) for (let x = 40; x < 160; x++) data[y * width + x] = 220;
  const found = detectSegments({ data, width, height }, { minLength: 30 });
  assert.equal(found.length, 4);
});
