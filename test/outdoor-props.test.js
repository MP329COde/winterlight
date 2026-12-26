import test from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENT_TYPES } from '../src/scene-data.js';
import { alignElements } from '../src/editor/align.js';
import * as outdoor from '../src/props-outdoor.js';

const builders = {
  lightarch: outdoor.buildLightArch, candycane: outdoor.buildCandyCane, lightstar: outdoor.buildLightStar,
  frontdoor: outdoor.buildFrontDoor, mailbox: outdoor.buildMailbox, bench: outdoor.buildBench,
  brazier: outdoor.buildBrazier, icicles: outdoor.buildIcicles, marketstall: outdoor.buildMarketStall
};

test('décorations extérieures : chaque choix et chaque borne construit des géométries finies', () => {
  for (const [type, build] of Object.entries(builders)) {
    const { params, defaults, category } = ELEMENT_TYPES[type];
    assert.equal(category, 'outdoor');
    const variants = [defaults];
    for (const [key, rule] of Object.entries(params)) {
      if (rule.type === 'enum') variants.push(...rule.values.map(value => ({ ...defaults, [key]: value })));
      if (rule.type === 'bool') variants.push({ ...defaults, [key]: !defaults[key] });
      if (rule.type === 'number') variants.push({ ...defaults, [key]: rule.min }, { ...defaults, [key]: rule.max });
    }
    for (const values of variants) {
      const item = build({ params: values });
      item.animate?.(1.5);
      let meshes = 0;
      item.object.traverse(mesh => {
        if (!mesh.isMesh) return;
        meshes++;
        assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite), `${type} ${JSON.stringify(values)}`);
        if (mesh.isInstancedMesh) assert.ok(mesh.instanceMatrix.array.every(Number.isFinite), `${type} ${JSON.stringify(values)}`);
      });
      assert.ok(meshes > 0, type);
      item.dispose();
    }
  }
});

const source = { id: 'canne', type: 'candycane', name: 'Canne', position: [1, 0, 2], rotation: [0, 0, 0], scale: [1, 1, 1], params: {} };

test('alignement : rangée, allée et cercle, l’original restant le premier point', () => {
  const line = alignElements(source, { mode: 'line', count: 3, spacing: 2 });
  assert.deepEqual(line.map(item => item.position), [[3, 0, 2], [5, 0, 2]]);
  assert.ok(line.every(item => !item.id && !item.name));

  const alley = alignElements(source, { mode: 'alley', count: 2, spacing: 1, width: 3 });
  assert.deepEqual(alley.map(item => item.position), [[2, 0, 2], [1, 0, 5], [2, 0, 5]]);
  assert.deepEqual(alley.map(item => item.rotation[1]), [0, 180, 180]);

  const circle = alignElements(source, { mode: 'circle', count: 4, radius: 2 });
  assert.equal(circle.length, 3);
  for (const item of circle) assert.ok(Math.abs(Math.hypot(item.position[0] - 1, item.position[2]) - 2) < 1e-3);
  assert.deepEqual(source.position, [1, 0, 2]);
});
