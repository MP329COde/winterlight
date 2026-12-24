import test from 'node:test';
import assert from 'node:assert/strict';
import { customizedData, sanitizeSceneCustom, withCustom, withoutScene } from '../src/scene-custom.js';
import { validateSettings, defaults } from '../src/settings.js';
import { visualKey } from '../src/photo-bake.js';

const settings = { scene: 'fireplace', sceneCustom: {} };
const data = { elements: [{ id: 'g', type: 'stringlights', position: [1, 2, 0], rotation: [0, 0, 0], scale: [1, 1, 1], params: { density: 9, foliage: 'fir' } }], remove: [], overrides: [] };

test('une retouche s’applique par-dessus la scène sans la modifier', () => {
  const sceneCustom = withCustom({}, settings, scene => {
    scene.edits.g = { offset: [0, .5, 0], scale: 2, params: { foliage: 'holly', density: 99, evil: 1 } };
    scene.added.push({ id: 'mon-snowman-1', type: 'snowman', position: [0, 0, 1] });
    scene.objects.floor = { color: '#AA0000' };
    scene.objects['wall-left'] = { hidden: true };
  });
  const merged = customizedData(data, { ...settings, sceneCustom });
  const [garland, snowman] = merged.elements;
  assert.deepEqual(garland.position, [1, 2.5, 0]);
  assert.deepEqual(garland.scale, [2, 2, 2]);
  assert.equal(garland.params.foliage, 'holly');
  assert.equal(garland.params.density, 20);
  assert.equal('evil' in garland.params, false);
  assert.equal(snowman.type, 'snowman');
  assert.deepEqual(merged.remove, ['wall-left']);
  assert.deepEqual(merged.looks, { floor: { color: '#aa0000' } });
  assert.equal(data.elements[0].params.foliage, 'fir');
});

test('les entrées douteuses sont écartées, et « rien » reste vide', () => {
  assert.deepEqual(sanitizeSceneCustom(null), {});
  assert.deepEqual(sanitizeSceneCustom({ fireplace: { added: [{ id: 'x', type: 'model', position: [0, 0, 0] }, { id: 'y', type: 'dragon', position: [0, 0, 0] }], edits: { g: {} }, objects: { floor: { color: 'red' } } } }), {});
  assert.equal(customizedData(data, settings), data);
  assert.deepEqual(withoutScene({ fireplace: { added: [] }, tree: { edits: {} } }, settings), { tree: { edits: {} } });
});

test('les réglages gardent la personnalisation, sans périmer les boucles quand elle est vide', () => {
  const sceneCustom = { fireplace: { edits: { g: { hidden: true } } } };
  assert.deepEqual(validateSettings({ ...defaults, sceneCustom }).sceneCustom, sceneCustom);
  const plain = validateSettings(defaults), { sceneCustom: unused, ...before } = plain;
  assert.equal(visualKey(plain), visualKey(before));
  assert.notEqual(visualKey({ ...plain, sceneCustom }), visualKey(plain));
});
