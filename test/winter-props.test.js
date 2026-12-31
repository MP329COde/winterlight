import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ELEMENT_TYPES } from '../src/scene-data.js';
import { buildSantaSleigh } from '../src/props-winter-sleigh.js';
import { buildBandstand } from '../src/props-winter-bandstand.js';
import { buildWoodBridge } from '../src/props-winter-bridge.js';
import { buildIcePond } from '../src/props-winter-pond.js';
import { buildCobblePath } from '../src/props-winter-path.js';
import { buildDryStoneWall } from '../src/props-winter-wall.js';
import { buildCarousel } from '../src/props-winter-carousel.js';
import { buildIceSculpture } from '../src/props-winter-ice.js';
import { buildFrozenFountain } from '../src/props-winter-fountain.js';
import { buildCampfire } from '../src/props-winter-campfire.js';
import { buildBridge } from '../src/props-bridges.js';
import { buildWireFence } from '../src/props-fences.js';
import { buildGate } from '../src/props-gates.js';

const builders = { santasleigh: buildSantaSleigh, bandstand: buildBandstand, woodbridge: buildWoodBridge, icepond: buildIcePond,
  cobblepath: buildCobblePath, drystonewall: buildDryStoneWall, carousel: buildCarousel, icesculpture: buildIceSculpture,
  frozenfountain: buildFrozenFountain, campfire: buildCampfire, bridge: buildBridge, wirefence: buildWireFence, gate: buildGate };
const finite = array => array.every(Number.isFinite);

for (const [type, build] of Object.entries(builders)) {
  test(`${type} : toutes les variantes sont finies, posées au sol, animées et légères`, () => {
    const { params, defaults, help, category } = ELEMENT_TYPES[type], variants = [defaults];
    assert.equal(category, 'outdoor');
    for (const [key, rule] of Object.entries(params)) {
      assert.ok(help[key], `${type}.${key} sans aide`);
      if (rule.type === 'enum') variants.push(...rule.values.map(value => ({ ...defaults, [key]: value })));
      if (rule.type === 'bool') variants.push({ ...defaults, [key]: !defaults[key] });
      if (rule.type === 'number') variants.push({ ...defaults, [key]: rule.min }, { ...defaults, [key]: rule.max });
    }
    for (const values of variants) {
      const item = build({ params: values }, {});
      for (const time of [0, 1.3, 47]) item.animate?.(time, { wind: .4 });
      item.object.updateMatrixWorld(true);
      let triangles = 0;
      item.object.traverse(child => {
        assert.ok(finite(child.matrixWorld.elements), `${type} ${JSON.stringify(values)}`);
        if (!child.isMesh) return;
        const { position, normal } = child.geometry.attributes;
        assert.ok(finite(position.array) && (!normal || finite(normal.array)), `${type} ${JSON.stringify(values)}`);
        if (child.isInstancedMesh) assert.ok(finite(child.instanceMatrix.array), type);
        triangles += (child.geometry.index?.count ?? position.count) / 3 * (child.isInstancedMesh ? child.count : 1);
      });
      assert.ok(triangles > 100 && triangles < 1.2e6, `${type} : ${triangles} triangles`);
      const box = new THREE.Box3().setFromObject(item.object);
      assert.ok(box.min.y > -.6 && box.min.y < .1, `${type} : base à ${box.min.y}`);
      item.dispose();
    }
  });
}

test('ponts, clôtures et portails : toutes les combinaisons de style se construisent', () => {
  const cases = [['bridge', buildBridge, 'style', 'railing'], ['bridge', buildBridge, 'style', 'arches'], ['wirefence', buildWireFence, 'style', 'layout'],
    ['wirefence', buildWireFence, 'layout', 'post'], ['gate', buildGate, 'style', 'pillar'], ['gate', buildGate, 'style', 'leaves']];
  const values = rule => rule.type === 'enum' ? rule.values : [rule.min, rule.max];
  for (const [type, build, one, two] of cases) {
    const { params, defaults } = ELEMENT_TYPES[type];
    for (const a of values(params[one])) for (const b of values(params[two])) {
      const item = build({ params: { ...defaults, opening: 1.2, [one]: a, [two]: b } }, {});
      const box = new THREE.Box3().setFromObject(item.object);
      assert.ok(finite(box.min.toArray()) && finite(box.max.toArray()), `${type} ${a} ${b}`);
      item.dispose();
    }
  }
});

test('clôture : suit le relief sans cumuler d’un calage à l’autre', () => {
  const { defaults } = ELEMENT_TYPES.wirefence, item = buildWireFence({ params: { ...defaults, length: 6 } }, {});
  const holder = new THREE.Group(); holder.add(item.object); holder.updateMatrixWorld(true);
  const height = () => new THREE.Box3().setFromObject(item.object).max.y, flat = height();
  item.place(holder, () => .5); const raised = height();
  item.place(holder, () => .5);
  assert.ok(Math.abs(raised - flat - .5) < .02, `${flat} → ${raised}`);
  assert.ok(Math.abs(height() - raised) < 1e-4);
  item.dispose();
});

test('clôture tracée : les poteaux suivent les points posés', () => {
  const { defaults } = ELEMENT_TYPES.wirefence;
  const item = buildWireFence({ params: { ...defaults, snow: false, points: [[0, 0, 0], [4, 0, 0], [4, 0, 3], [4, 0, 3], [0, 0, 0]] } }, {});
  const box = new THREE.Box3().setFromObject(item.object), size = box.getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.x - 4) < .3 && Math.abs(size.z - 3) < .3 && box.min.x > -.3 && box.min.z > -.3, JSON.stringify(box));
  item.dispose();
});
