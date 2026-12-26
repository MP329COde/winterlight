import test from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENT_TYPES } from '../src/scene-data.js';
import { buildWindow } from '../src/props-window.js';
import { buildNutcracker, buildStocking, buildStringLights, buildWreath } from '../src/props-festive.js';
import { buildFence, buildReindeer, buildStreetlamp } from '../src/props-village.js';
import { buildHouse } from '../src/props-houses.js';
import { buildLightDecor, LIGHT_ITEMS } from '../src/props-lights.js';
import { buildYardDecor, YARD_ITEMS } from '../src/props-yard-toys.js';

const builders = {
  window: buildWindow, wreath: buildWreath, stocking: buildStocking, nutcracker: buildNutcracker, stringlights: buildStringLights,
  house: buildHouse, lightdecor: buildLightDecor, yarddecor: buildYardDecor, reindeer: buildReindeer, streetlamp: buildStreetlamp, fence: buildFence
};

test('objets de fête : chaque choix de chaque type construit des géométries finies', () => {
  for (const [type, build] of Object.entries(builders)) {
    const { params, defaults } = ELEMENT_TYPES[type];
    const variants = [defaults];
    for (const [key, rule] of Object.entries(params)) {
      if (rule.type === 'enum') variants.push(...rule.values.map(value => ({ ...defaults, [key]: value })));
      if (rule.type === 'bool') variants.push({ ...defaults, [key]: !defaults[key] });
      if (rule.type === 'number') variants.push({ ...defaults, [key]: rule.min }, { ...defaults, [key]: rule.max });
    }
    for (const values of variants) {
      const item = build({ params: values }, {});
      let meshes = 0;
      item.object.traverse(mesh => {
        if (!mesh.isMesh) return;
        meshes++;
        assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite), `${type} ${JSON.stringify(values)}`);
        if (mesh.isInstancedMesh) assert.ok(mesh.instanceMatrix.array.every(Number.isFinite), type);
      });
      assert.ok(meshes > 0, type);
      item.dispose();
    }
  }
});

test('décorations : chaque modèle proposé dans les réglages a son constructeur', () => {
  assert.deepEqual(ELEMENT_TYPES.lightdecor.params.item.values, Object.keys(LIGHT_ITEMS));
  assert.deepEqual(ELEMENT_TYPES.yarddecor.params.item.values, Object.keys(YARD_ITEMS));
  assert.ok(Object.keys(LIGHT_ITEMS).length + Object.keys(YARD_ITEMS).length >= 40);
});
