import test from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENT_TYPES, createSceneData, validateSceneData } from '../src/scene-data.js';

test('horizon : les couleurs libres sont facultatives et conservées', () => {
  assert.equal(ELEMENT_TYPES.horizon.defaults.custom, false);
  const scene = createSceneData({ id: 'essai-ciel' });
  scene.elements = [{ id: 'ciel', type: 'horizon', position: [0, 0, 0], params: { custom: true, zenithColor: '#102040', glowColor: '#c08090' } }];
  const { params } = validateSceneData(scene).elements[0];
  assert.deepEqual([params.custom, params.zenithColor, params.glowColor], [true, '#102040', '#c08090']);
});
