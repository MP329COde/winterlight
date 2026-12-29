import assert from 'node:assert/strict';
import test from 'node:test';
import { serializeSceneData, validateSceneData, createSceneData } from '../src/scene-data.js';

const scene = () => createSceneData({ id: 'essai-teinte', label: 'Essai' });
const model = extra => ({ id: 'canape', type: 'model', model: 'content/models/canape-beige.glb', ...extra });

test('la teinte d’un modèle est gardée dans la scène, et absente tant qu’on n’en choisit pas', () => {
  const data = { ...scene(), elements: [model({ tints: { 0: '#AA0000' } })] };
  assert.deepEqual(validateSceneData(data).elements[0].tints, { 0: '#aa0000' });
  assert.match(serializeSceneData(data), /"tints"/);
  assert.doesNotMatch(serializeSceneData({ ...scene(), elements: [model()] }), /tints/);
  assert.throws(() => validateSceneData({ ...scene(), elements: [model({ tints: { 0: 'rouge' } })] }), /tints/);
});

test('la couleur et la matière d’un objet de la scène s’enregistrent avec sa place', () => {
  const overrides = [{ target: 'sofa', position: [1, 0, 0], color: '#123456', texture: 'velour', repeat: 500, plain: false, inconnu: 1 }];
  assert.deepEqual(validateSceneData({ ...scene(), overrides }).overrides, [{ target: 'sofa', color: '#123456', texture: 'velour', repeat: 40, position: [1, 0, 0] }]);
});
