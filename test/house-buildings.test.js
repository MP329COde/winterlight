import test from 'node:test';
import assert from 'node:assert/strict';
import { BAY_MODELS, FACADE_STYLES, LIMITS, cleanPlan, fitOpening, styleFacade } from '../src/house/plan.js';
import { HOUSE_TEMPLATES, templatePlan } from '../src/house/templates.js';
import { insideCamera, sceneFromHouse } from '../src/house/scene.js';
import { houseContents } from '../src/house/follow.js';
import { lifeScale } from '../src/house/life-scale.js';
import { buildCustomHouse } from '../src/house/build.js';

test('des bâtiments sont proposés, et chaque modèle se construit sans ouverture rognée', () => {
  assert.ok(HOUSE_TEMPLATES.filter(item => item.category === 'building').length >= 8);
  for (const { id, plan } of HOUSE_TEMPLATES) {
    for (const o of plan.openings) {
      const fitted = fitOpening(o, plan.blocks.find(b => b.id === o.block));
      assert.ok(Math.abs(fitted.width - o.width) < .35 && Math.abs(fitted.height - o.height) < .45, `${id} ${o.id}`);
    }
    buildCustomHouse({ id, params: { plan } }, {}).dispose();
  }
});

test('un immeuble garde ses étages et sa largeur', () => {
  const plan = cleanPlan({ blocks: [{ width: 30, depth: 12, floors: 8, height: 24 }] });
  assert.deepEqual([plan.blocks[0].width, plan.blocks[0].floors, plan.blocks[0].height], [30, 8, 24]);
  assert.ok(LIMITS.floors >= 8);
});

test('chaque style de façade remplit la façade et garde une porte', () => {
  const plan = templatePlan('architecte'), block = plan.blocks[0];
  for (const style of Object.keys(FACADE_STYLES)) {
    const openings = styleFacade(block, 'front', style);
    assert.ok(openings.length >= block.floors, style);
    assert.equal(openings.filter(o => o.kind === 'door').length, 1, style);
    assert.equal(cleanPlan({ ...plan, openings }).openings.length, openings.length);
  }
  assert.ok(Object.keys(BAY_MODELS).length >= 5);
});

test('un fond pris à l’intérieur garde la vue et les objets de la maison', () => {
  const plan = templatePlan('salon'), camera = insideCamera(plan, 'v1', 0);
  assert.ok(Math.abs(camera.position[2]) < plan.blocks[0].depth / 2 && camera.position[1] < plan.blocks[0].height);
  const at = (id, type, position, extra = {}) => ({ id, type, position, rotation: [0, 0, 0], scale: [1, 1, 1], params: {}, ...extra });
  const house = at('h', 'customhouse', [10, 0, 5], { rotation: [0, 90, 0], params: { plan } });
  const doc = { elements: [house, at('lampe', 'candle', [10.5, .8, 5.5], { home: 'h' }), at('dedans', 'candle', [10, .1, 5]), at('dehors', 'candle', [40, 0, 5])] };
  const contents = houseContents(doc, house);
  assert.deepEqual(contents.map(item => item.id), ['lampe', 'dedans']);
  assert.deepEqual(contents[0].position, [-.5, .8, .5]);
  const scene = sceneFromHouse(plan, { id: 'essai', label: 'Essai', camera, contents });
  assert.deepEqual(scene.camera, camera);
  assert.equal(scene.elements.filter(item => item.home === 'maison').length, 2);
});

test('les meubles sont à taille réelle dans une maison à taille réelle', () => {
  assert.ok(lifeScale({ height: 2.8, floors: 1 }, { type: 'furniture', params: { item: 'sofa2' } }) < .8);
  assert.equal(lifeScale({ height: 1.5, floors: 1 }, { type: 'furniture', params: {} }), 1);
});

test('dans la vue 3D, une façade et un point désignent la bonne ouverture', async () => {
  const { alongFace, corners, facePoint, itemAt } = await import('../src/editor/house-direct.js');
  const plan = templatePlan('architecte'), block = plan.blocks[0];
  for (const face of ['front', 'back', 'left', 'right']) {
    const [x, , z] = facePoint(block, face, 1.2, 1);
    assert.ok(Math.abs(alongFace(block, face, x, z) - 1.2) < 1e-9, face);
  }
  const door = templatePlan('cottage').openings.find(o => o.kind === 'door');
  const cottage = templatePlan('cottage');
  assert.deepEqual(itemAt(cottage, { block: door.block, face: door.face, x: door.x, y: 1 }), { type: 'openings', id: door.id });
  assert.equal(corners(cottage, { type: 'openings', id: door.id }).length, 4);
  assert.equal(itemAt(cottage, { block: 'v1', face: 'front', x: 99, y: 99 }), null);
});

test('le sol est découpé sous les maisons visitables seulement', async () => {
  const { houseCutUniforms, updateHouseCuts } = await import('../src/house-cuts.js');
  const holder = { position: { x: 4, y: 0, z: 2 }, rotation: { y: Math.PI / 2 }, scale: { x: 1, z: 1 } };
  updateHouseCuts([{ spec: { type: 'customhouse', params: { plan: cleanPlan({ blocks: [{ x: 1, width: 6, depth: 4 }] }) } }, holder }, { spec: { type: 'candle', params: {} }, holder }]);
  assert.equal(houseCutUniforms.houseCutCount.value, 1);
  const at = houseCutUniforms.houseCutAt.value[0];
  assert.ok(Math.abs(at.x - 4) < 1e-9 && Math.abs(at.y - 1) < 1e-9);
  updateHouseCuts([]);
  assert.equal(houseCutUniforms.houseCutCount.value, 0);
});

test('les tableaux d’emprises sont lisibles par le moteur 3D', async () => {
  const { houseCutUniforms } = await import('../src/house-cuts.js');
  for (const key of ['houseCutAt', 'houseCutSize']) assert.ok(houseCutUniforms[key].value.every(v => typeof v.toArray === 'function'), key);
});
