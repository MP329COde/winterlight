import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecoratedTree } from '../src/christmas-tree.js';
import { BUILTIN_DECOR_MODELS } from '../src/component-models.js';
import { defaults } from '../src/settings.js';

const textures = { pbr: () => ({}), needles: () => null };
const families = ['treeTrimModel', 'treeGarlandModel', 'treeTopperModel'];

test('décors du sapin : chaque choix se construit avec des géométries finies', () => {
  const tree = createDecoratedTree({ textures, quality: 'low' });
  const extras = tree.root.getObjectByName('tree-extras');
  for (const family of families) for (const id of Object.keys(BUILTIN_DECOR_MODELS[family].choices)) {
    tree.apply({ ...defaults, treeQuality: 'low', [family]: id });
    const group = extras.getObjectByName(`tree-${family.slice(4, -5).toLowerCase()}`);
    extras.traverse(mesh => {
      if (!mesh.isMesh) return;
      assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite), `${id} : ${mesh.name}`);
      if (mesh.isInstancedMesh) assert.ok(mesh.instanceMatrix.array.every(Number.isFinite), `${id} : ${mesh.name}`);
    });
    const builtIn = ['ribbon', 'star', 'none'].includes(id);
    assert.equal(group.children.length === 0, builtIn, `${family}.${id}`);
    assert.equal(tree.root.getObjectByName('tree-ribbon').visible, family !== 'treeGarlandModel' || id === 'ribbon');
    assert.equal(tree.star.visible, family !== 'treeTopperModel' || id === 'star');
  }
});
