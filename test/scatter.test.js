import test from 'node:test';
import assert from 'node:assert/strict';
import { scatterElements } from '../src/editor/scatter.js';
import { ELEMENT_TYPES, createSceneData, validateSceneData } from '../src/scene-data.js';

const treeOptions = (extra = {}) => ({
  type: 'tree', count: 40, seed: 'neige', minSpacing: .8,
  area: { x: 2, z: -3, width: 20, depth: 12 },
  ranges: { height: [1.5, 3], scale: [.9, 1.1], rotationY: [0, 360], params: { bulbs: [60, 200], palette: ['classic', 'nordic', 'rose'], lightColor: ['warm', 'gold'] } },
  models: ['nordmann', 'epicea', 'pin-sylvestre'],
  ...extra
});

test('dispersion : nombre demandé, éléments valides pour le format de scène', () => {
  const elements = scatterElements(treeOptions());
  assert.equal(elements.length, 40);
  const data = { ...createSceneData({ id: 'essai', label: 'Essai' }), elements };
  const clean = validateSceneData(data);
  assert.equal(clean.elements.length, 40);
  for (const element of elements) assert.equal(element.type, 'tree');
});

test('dispersion : positions et paramètres dans les bornes', () => {
  const rule = ELEMENT_TYPES.tree.params;
  for (const element of scatterElements(treeOptions())) {
    const [x, y, z] = element.position;
    assert.ok(x >= 2 - 10 && x <= 2 + 10 && z >= -3 - 6 && z <= -3 + 6, `position ${element.position}`);
    assert.equal(y, 0);
    assert.ok(element.params.height >= 1.5 && element.params.height <= 3);
    assert.ok(element.params.height >= rule.height.min && element.params.height <= rule.height.max);
    assert.ok(Number.isInteger(element.params.bulbs) && element.params.bulbs >= 60 && element.params.bulbs <= 200);
    assert.ok(['classic', 'nordic', 'rose'].includes(element.params.palette));
    assert.ok(['warm', 'gold'].includes(element.params.lightColor));
    assert.ok(['nordmann', 'epicea', 'pin-sylvestre'].includes(element.params.model));
    assert.ok(element.scale[0] >= .9 && element.scale[0] <= 1.1 && element.scale.every(v => v === element.scale[0]));
    assert.ok(element.rotation[1] >= 0 && element.rotation[1] <= 360 && element.rotation[0] === 0 && element.rotation[2] === 0);
  }
});

test('dispersion : zone circulaire respectée', () => {
  const elements = scatterElements({ type: 'gift', count: 60, seed: 3, area: { x: 1, z: 1, radius: 4 }, minSpacing: .2, ranges: { params: { width: [.2, .5], style: ['parcel', 'hatbox'] } } });
  assert.equal(elements.length, 60);
  for (const { position: [x, , z], params } of elements) {
    assert.ok(Math.hypot(x - 1, z - 1) <= 4 + 1e-3);
    assert.ok(params.width >= .2 && params.width <= .5);
    assert.ok(['parcel', 'hatbox'].includes(params.style));
  }
});

test('dispersion : même graine, même résultat ; autre graine, autre résultat', () => {
  assert.deepEqual(scatterElements(treeOptions()), scatterElements(treeOptions()));
  assert.notDeepEqual(scatterElements(treeOptions()), scatterElements(treeOptions({ seed: 'givre' })));
});

test('dispersion : éléments tous différents', () => {
  const elements = scatterElements(treeOptions());
  const signatures = new Set(elements.map(item => JSON.stringify([item.params, item.scale, item.rotation])));
  assert.equal(signatures.size, elements.length);
});

test('dispersion : espacement minimal respecté, y compris avec les éléments existants', () => {
  const existing = [{ id: 'sapin-decore', position: [2, 0, -3] }];
  const elements = scatterElements(treeOptions({ count: 60, minSpacing: 1.2, existing }));
  const points = [...existing, ...elements].map(item => item.position);
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
    assert.ok(Math.hypot(points[i][0] - points[j][0], points[i][2] - points[j][2]) >= 1.2 - 2e-3, `points ${i} et ${j} trop proches`);
  }
});

test('dispersion : abandon propre si l’espacement est impossible', () => {
  const elements = scatterElements({ type: 'candle', count: 100, seed: 1, area: { x: 0, z: 0, width: 2, depth: 2 }, minSpacing: 1 });
  assert.ok(elements.length > 0 && elements.length < 100);
  assert.equal(scatterElements({ type: 'candle', count: 0, area: { x: 0, z: 0, radius: 1 } }).length, 0);
});

test('dispersion : ids uniques, sans collision avec les éléments existants', () => {
  const existing = [{ id: 'sapin-decore', position: [50, 0, 50] }, { id: 'sapin-decore-2', position: [60, 0, 60] }];
  const elements = scatterElements(treeOptions({ count: 120, minSpacing: .3, existing }));
  const ids = elements.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!ids.includes('sapin-decore') && !ids.includes('sapin-decore-2'));
});

test('dispersion : modèles 3D et nombre plafonné', () => {
  const models = ['content/models/lanterne.glb', 'content/models/luge.glb'];
  const elements = scatterElements({ type: 'model', count: 900, seed: 9, area: { x: 0, z: 0, width: 200, depth: 200 }, models });
  assert.equal(elements.length, 500);
  assert.ok(elements.every(item => models.includes(item.model)));
  validateSceneData({ ...createSceneData({ id: 'essai', label: 'Essai' }), elements });
  assert.throws(() => scatterElements({ type: 'inconnu', count: 1, area: { x: 0, z: 0, radius: 1 } }));
  assert.throws(() => scatterElements({ type: 'tree', count: 1, area: { x: 0 } }));
});
