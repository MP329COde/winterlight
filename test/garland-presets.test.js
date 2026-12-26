import test from 'node:test';
import assert from 'node:assert/strict';
import { GARLAND_PRESETS, applyPreset } from '../src/garland-presets.js';
import { FOLIAGE_SPECIES, GARLAND_DECOR, BULB_SHAPES } from '../src/garland-wire.js';
import { ELEMENT_TYPES, validateSceneData } from '../src/scene-data.js';
import { buildStringLights } from '../src/props-festive.js';

const scene = params => validateSceneData({ format: 1, id: 'essai', base: 'empty', label: { fr: 'Essai' }, elements: [{ id: 'g', type: 'stringlights', params }] }).elements[0].params;
const finite = item => { let ok = true; item.object.traverse(o => { if (o.isMesh) ok &&= o.geometry.attributes.position.array.every(Number.isFinite) && (!o.isInstancedMesh || o.instanceMatrix.array.every(Number.isFinite)); }); return ok; };

test('chaque préréglage est valide, se construit et garde le tracé', () => {
  const points = [[0, 0, 0], [1.5, .4, 0], [3, 0, 0]];
  for (const preset of GARLAND_PRESETS) {
    const params = scene(applyPreset({ ...ELEMENT_TYPES.stringlights.defaults, points, segments: [{ shape: 'arc', colors: 'cold' }] }, preset.id));
    assert.deepEqual(params.points, points, preset.id);
    assert.deepEqual(params.segments, [{ shape: 'arc' }], preset.id);
    const item = buildStringLights({ params });
    assert.ok(finite(item), preset.id); item.animate(1.3, {}); item.dispose();
  }
});

test('toutes les essences, tous les décors et toutes les ampoules se construisent', () => {
  const base = ELEMENT_TYPES.stringlights.defaults;
  for (const foliage of FOLIAGE_SPECIES) { const item = buildStringLights({ params: { ...base, greenery: true, foliage, length: 1 } }); assert.ok(finite(item), foliage); item.dispose(); }
  for (const decor of GARLAND_DECOR) { const item = buildStringLights({ params: { ...base, decor: [decor], length: 1 } }); assert.ok(finite(item), decor); item.dispose(); }
  for (const bulb of BULB_SHAPES) { const item = buildStringLights({ params: { ...base, bulb, length: 1, wire: 'twisted', hang: .2 } }); assert.ok(finite(item), bulb); item.dispose(); }
});

test('une valeur hors liste est refusée', () => {
  for (const bad of [{ decor: ['dragon'] }, { foliage: 'cactus' }, { palette: ['red'] }, { decorColors: 'x' }]) assert.throws(() => scene(bad));
});
