import assert from 'node:assert/strict';
import test from 'node:test';
import { SEAT_ITEMS, SHAPE_PARAMS, cleanShape, shapeOf } from '../src/furniture-shape.js';
import { FURNITURE } from '../src/element-collections.js';
import { createSceneData, serializeSceneData, validateSceneData } from '../src/scene-data.js';

const scene = shape => ({ ...createSceneData({ id: 'essai-siege', label: 'Essai' }), elements: [{ id: 'canape', type: 'furniture', params: { item: 'sofa3', ...(shape ? { shape } : {}) } }] });

test('chaque siège de l’atelier existe et a une forme complète', () => {
  for (const item of SEAT_ITEMS) {
    assert.ok(FURNITURE[item], item);
    const shape = shapeOf(item);
    for (const key of Object.keys(SHAPE_PARAMS)) assert.notEqual(shape[key], undefined, `${item}.${key}`);
    assert.deepEqual(cleanShape(shape), shape, item);
  }
});

test('la forme n’est écrite que si on la change ; elle est bornée et vérifiée', () => {
  assert.doesNotMatch(serializeSceneData(scene()), /"shape"/);
  assert.deepEqual(validateSceneData(scene({ seats: 9, armStyle: 'none' })).elements[0].params.shape, { seats: 5, armStyle: 'none' });
  assert.throws(() => validateSceneData(scene({ armStyle: 'baroque' })), /shape/);
});
