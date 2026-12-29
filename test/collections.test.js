import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ELEMENT_TYPES } from '../src/scene-data.js';
import { buildTimber } from '../src/props-structure.js';
import { buildDoor } from '../src/props-doors.js';
import { buildFurniture } from '../src/props-furniture.js';
import { buildPresent } from '../src/props-presents.js';
import { buildTabletop } from '../src/props-tabletop.js';
import { buildFixture } from '../src/props-fixtures.js';
import { buildToy } from '../src/props-toys.js';
import { buildGarden } from '../src/props-garden.js';

const builders = { timber: buildTimber, door: buildDoor, furniture: buildFurniture, present: buildPresent, tabletop: buildTabletop, garden: buildGarden, fixture: buildFixture, toy: buildToy };
const finite = array => array.every(Number.isFinite);

// Suspensions qui partent du plafond, et pièces de charpente en hauteur : leur base n'est pas au sol.
const HANGING = { timber: ['hangingbeam'], furniture: ['chandelier', 'antlerlamp'],
  fixture: ['industrial', 'globes', 'wagon', 'moravian', 'hanginglantern', 'edison', 'sconce', 'walllantern'] };
const ELEVATED = { timber: ['beam', 'hewnbeam', 'corbelbeam', 'joists', 'coffered', 'truss', 'archedtruss', 'crosstruss', 'portal', 'mantelbeam'] };

// Toutes les variantes : défaut, chaque valeur d'énumération, booléens inversés, bornes min et max des nombres.
function variantsOf(type) {
  const { params, defaults } = ELEMENT_TYPES[type], variants = [defaults];
  for (const [key, rule] of Object.entries(params)) {
    if (rule.type === 'enum') variants.push(...rule.values.map(value => ({ ...defaults, [key]: value })));
    if (rule.type === 'bool') variants.push({ ...defaults, [key]: !defaults[key] });
    if (rule.type === 'number') variants.push({ ...defaults, [key]: rule.min }, { ...defaults, [key]: rule.max });
  }
  return variants;
}

function checkType(type) {
  const { params, help, valueLabels, category } = ELEMENT_TYPES[type], build = builders[type];
  assert.equal(typeof category, 'string');
  for (const key of Object.keys(params)) assert.ok(help[key], `${type}.${key} sans aide`);
  for (const [key, rule] of Object.entries(params)) {
    if (rule.type === 'enum') for (const value of rule.values) assert.ok(valueLabels?.[value], `${type}.${key}=${value} sans libellé`);
  }
  for (const values of variantsOf(type)) {
    const label = JSON.stringify(values);
    const item = build({ params: values }, {});
    for (const time of [0, 1.3, 47]) item.animate?.(time, { wind: .4 });
    item.object.updateMatrixWorld(true);
    let triangles = 0;
    item.object.traverse(child => {
      assert.ok(finite(child.matrixWorld.elements), `${type} ${label}`);
      if (!child.isMesh) return;
      const { position, normal } = child.geometry.attributes;
      assert.ok(finite(position.array) && (!normal || finite(normal.array)), `${type} ${label}`);
      if (child.isInstancedMesh) assert.ok(finite(child.instanceMatrix.array), `${type} ${label}`);
      triangles += (child.geometry.index?.count ?? position.count) / 3 * (child.isInstancedMesh ? child.count : 1);
    });
    assert.ok(triangles > 50 && triangles < 250000, `${type} ${label} : ${triangles} triangles`);
    const hanging = (HANGING[type] ?? []).includes(values.item), elevated = (ELEVATED[type] ?? []).includes(values.item);
    if (!hanging && !elevated) {
      const box = new THREE.Box3().setFromObject(item.object);
      assert.ok(box.min.y > -.1 && box.min.y < .1, `${type} ${label} : base à ${box.min.y}`);
    }
    item.dispose();
  }
}

test('timber : toutes les variantes sont finies, légères, et posées ou suspendues correctement', () => checkType('timber'));
test('door : toutes les variantes sont finies, légères et posées au seuil', () => checkType('door'));
test('furniture : toutes les variantes sont finies, légères et posées au sol', () => checkType('furniture'));
test('present : toutes les variantes sont finies, légères et posées au sol', () => checkType('present'));
test('tabletop : toutes les variantes sont finies, légères et posées sur le plateau', () => checkType('tabletop'));
test('garden : toutes les variantes sont finies, légères et posées au sol', () => checkType('garden'));
test('fixture : toutes les variantes sont finies, légères, et chacune porte sa lumière', () => {
  checkType('fixture');
  for (const item of ELEMENT_TYPES.fixture.params.item.values) {
    const built = buildFixture({ params: { ...ELEMENT_TYPES.fixture.defaults, item } }, {}), lights = [];
    built.object.traverse(child => { if (child.isLight) lights.push(child); });
    assert.ok(lights.length === 1 && lights[0].intensity > 0, item);
    const off = buildFixture({ params: { ...ELEMENT_TYPES.fixture.defaults, item, lit: false } }, {});
    off.object.traverse(child => { if (child.isLight) assert.equal(child.intensity, 0); });
  }
});
test('toy : toutes les variantes sont finies, légères et posées au sol', () => checkType('toy'));

test('sièges : les réglages de forme changent le meuble et restent bornés', () => {
  const size = shape => { const object = buildFurniture({ params: { ...ELEMENT_TYPES.furniture.defaults, item: 'sofa3', size: 1, shape } }, {}).object; object.updateMatrixWorld(true); return new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3()); };
  const base = size();
  assert.ok(size({ seats: 5 }).x > base.x && size({ seats: 1 }).x < base.x);
  assert.ok(size({ depth: 1.2 }).z > base.z);
  assert.ok(size({ legHeight: .3 }).y > base.y);
  assert.deepEqual(size({ seats: NaN, armStyle: 'inconnu' }), base);
  assert.ok(Math.abs(size({ seats: 99 }).x - size({ seats: 5 }).x) < 1e-6);
  for (const armStyle of ['square', 'none']) for (const legStyle of ['square', 'metal', 'none']) assert.ok(Number.isFinite(size({ armStyle, legStyle, cushions: 0, piping: false }).x));
});
