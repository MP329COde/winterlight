import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cameraFromPerspective, treesOfTrace } from '../src/editor/photo-place.js';

const current = { position: [0, 2, 10], target: [0, 2, 0], fov: 40 };

test('horizon au centre : caméra à plat, même recul, focale de la photo', () => {
  assert.deepEqual(cameraFromPerspective(current, { fov: 55, focal: 800, horizon: 500 }, 1000), { position: [0, 2, 10], target: [0, 2, 0], fov: 55 });
});

test('horizon en haut de la photo : la caméra plonge', () => {
  const camera = cameraFromPerspective(current, { fov: 55, focal: 800, horizon: 100 }, 1000);
  assert.ok(camera.position[1] > 2);
  assert.ok(Math.abs(Math.hypot(camera.position[1] - 2, camera.position[2]) - 10) < .01);
});

test('seuls les sapins du tracé sont repris, pied en bas de la forme', () => {
  const trees = treesOfTrace([{ kind: 'wall', points: [[0, 0], [1, 1]] }, { kind: 'tree', tree: 'birch', points: [[100, 200], [300, 800]] }]);
  assert.deepEqual(trees, [{ type: 'deciduous', params: { species: 'birch' }, u: .2, v: .8, size: .6 }]);
});
