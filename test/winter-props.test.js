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

const builders = { santasleigh: buildSantaSleigh, bandstand: buildBandstand, woodbridge: buildWoodBridge, icepond: buildIcePond,
  cobblepath: buildCobblePath, drystonewall: buildDryStoneWall, carousel: buildCarousel, icesculpture: buildIceSculpture,
  frozenfountain: buildFrozenFountain, campfire: buildCampfire };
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
