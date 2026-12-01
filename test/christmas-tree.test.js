import { resolveTreeStand } from '../src/tree-stands.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from 'three';
import { TREE_MODELS } from '../src/tree-models.js';
import { branchPoint, treeSkeleton, treeBranchMatrices, createConiferGeometry } from '../src/conifer.js';
import { createDecoratedTree, branchBudgets, ornamentPalettes } from '../src/christmas-tree.js';
import { defaults, interiorModels, exportSettings, importSettings } from '../src/settings.js';

const textures = { pbr: () => ({}), needles: () => null };
function dispose(root) {
  const geometries = new Set(), materials = new Set();
  root.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) materials.add(object.material);
    if (object.isInstancedMesh) object.dispose();
  });
  geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose());
}
const mesh = (tree, name) => tree.root.getObjectByName(name);
const positions = object => Array.from({ length: object.count }, (_, i) => {
  const matrix = new Matrix4(); object.getMatrixAt(i, matrix);
  return new Vector3().setFromMatrixPosition(matrix);
});

test('sapins : 42 architectures distinctes et sélectionnables, dont neuf formes hivernales', () => {
  assert.equal(interiorModels.length, 42);
  assert.equal(TREE_MODELS.filter(model => model.frosted).length, 9);
  assert.equal(new Set(TREE_MODELS.map(model => model.species)).size, 4);
  const signatures = new Set();
  for (const model of TREE_MODELS) {
    assert.equal(importSettings(exportSettings({ ...defaults, treeModel: model.id })).treeModel, model.id);
    const branches = treeSkeleton(model, 3.6);
    signatures.add(JSON.stringify(branches));
    assert.ok(branches.length > 60);
    branches.forEach(branch => {
      const tip = branchPoint(branch, 1);
      assert.ok([tip.x, tip.y, tip.z].every(Number.isFinite));
      assert.ok(tip.y > 0 && tip.y < 3.6);
    });
  }
  assert.equal(signatures.size, 42);
});

test('sapins : les trois LOD gardent les branches porteuses et libèrent les anciennes instances', () => {
  const tree = createDecoratedTree({ textures, quality: 'low' });
  let released = 0, previousBytes = 0, originalPositions;
  for (const treeQuality of ['low', 'medium', 'high']) {
    tree.apply({ ...defaults, treeQuality });
    assert.equal(tree.branchCount, branchBudgets[treeQuality]);
    assert.ok(tree.branchMatrixBytes > previousBytes); previousBytes = tree.branchMatrixBytes;
    const anchors = positions(mesh(tree, 'tree-baubles:lacquer'));
    if (originalPositions) assert.deepEqual(anchors, originalPositions);
    originalPositions = anchors;
    mesh(tree, 'tree-foliage:nordmann').addEventListener('dispose', () => released++);
  }
  assert.equal(released, 2);
  dispose(tree.root);
});

test('sapins : feuillage en volume et maillages finis pour chaque modèle et chaque qualité', () => {
  for (const model of TREE_MODELS) for (const quality of ['low', 'medium', 'high']) {
    const data = treeBranchMatrices(model, 3.6, branchBudgets[quality]);
    assert.equal(data.cards.length, branchBudgets[quality]);
    assert.ok(data.cards.every(matrix => matrix.elements.every(Number.isFinite)));
    const quadrants = new Set(data.cards.filter(matrix => Math.abs(matrix.elements[12]) > 1e-8 && Math.abs(matrix.elements[14]) > 1e-8)
      .map(matrix => `${Math.sign(matrix.elements[12])}:${Math.sign(matrix.elements[14])}`));
    assert.equal(quadrants.size, 4);
    const geometry = createConiferGeometry(model, quality);
    assert.ok(geometry.attributes.position.array.every(Number.isFinite));
    assert.equal(geometry.groups.length, model.frosted ? 4 : 3);
    assert.equal(geometry.groups.at(-1).materialIndex, 3);
    geometry.dispose();
  }
});

test('sapins : les 60 ornements ont des attaches sur le squelette et des matériaux distincts', () => {
  const tree = createDecoratedTree({ textures, quality: 'low' });
  for (const model of TREE_MODELS) {
    tree.apply({ ...defaults, treeQuality: 'low', treeModel: model.id });
    const skeleton = treeSkeleton(model, 3.6), cords = mesh(tree, 'tree-hanging-cords');
    for (let i = 0; i < cords.count; i++) {
      const matrix = new Matrix4(); cords.getMatrixAt(i, matrix);
      const top = new Vector3(0, .5, 0).applyMatrix4(matrix);
      assert.ok(skeleton.some(branch => branchPoint(branch, .88 + (i % 3) * .035).distanceTo(top) < 1e-5), model.id);
    }
    const visibleBases = [];
    // Le pied vient du réglage treeStandModel (défaut « auto » : le pied d'origine du modèle).
    mesh(tree, 'tree-bases').traverseVisible(object => { if (object.name.startsWith('tree-stand:')) visibleBases.push(object.name); });
    assert.deepEqual(visibleBases, [`tree-stand:${resolveTreeStand('auto', model.base).id}`]);
    const glass = mesh(tree, 'tree-baubles:glass');
    assert.equal(glass.count, 20);
    // Temps réel : pas de passe de transmission, le verre est une coque transparente.
    assert.equal(glass.material.transmission, 0);
    assert.ok(glass.material.transparent && glass.material.opacity < 1);
    assert.ok(mesh(tree, 'tree-baubles:lacquer').material.clearcoat > 0);
    assert.ok(mesh(tree, 'tree-baubles:satin').material.roughness > glass.material.roughness);
  }
  // Le précalcul photographique (photoDetail → ultra) rétablit la transmission, puis le temps réel la retire.
  const glass = mesh(tree, 'tree-baubles:glass');
  tree.apply({ ...defaults, treeQuality: 'low', photoDetail: true });
  assert.equal(glass.material.transmission, .9);
  assert.ok(glass.material.thickness > 0);
  assert.equal(glass.material.transparent, false);
  tree.apply({ ...defaults, treeQuality: 'low' });
  assert.equal(glass.material.transmission, 0);
  dispose(tree.root);
});

test('sapins : neige, ornements, lumières et absence restent indépendants après les changements', () => {
  const tree = createDecoratedTree({ textures, modelName: 'none', quality: 'low' });
  assert.equal(tree.root.visible, false); assert.equal(tree.branchCount, 0);
  for (const treeModel of ['nordmann', 'coussins-de-neige']) for (const ornamentPalette of Object.keys(ornamentPalettes)) {
    tree.apply({ ...defaults, treeModel, treeQuality: 'low', ornamentPalette, lights: false, treeOrnaments: false, treeSnow: false });
    assert.equal(tree.root.visible, true);
    assert.equal(tree.ornaments.visible, false); assert.equal(tree.lights.visible, false); assert.equal(tree.snowBranches.visible, false);
    assert.equal(mesh(tree, 'tree-ribbon').material.color.getHex(), ornamentPalettes[ornamentPalette][0]);
    tree.apply({ ...defaults, treeModel, treeQuality: 'low', ornamentPalette });
    assert.equal(tree.ornaments.visible, true); assert.equal(tree.snowBranches.visible, true);
    tree.animate(0, 'steady');
    const bulbs = mesh(tree, 'tree-led-filaments'), before = bulbs.instanceColor.array.slice();
    tree.animate(27, 'steady'); assert.deepEqual(bulbs.instanceColor.array, before);
    tree.apply({ ...defaults, treeModel: 'none', treeQuality: 'low' });
    tree.root.traverseVisible(() => assert.fail('Un élément du sapin masqué reste visible.'));
  }
  dispose(tree.root);
});

test('sapins : les entrées invalides échouent explicitement et deux ampoules restent valides', () => {
  assert.throws(() => createDecoratedTree({ textures, bulbs: 1 }), RangeError);
  assert.throws(() => createDecoratedTree({ textures, height: 0 }), RangeError);
  const tree = createDecoratedTree({ textures, bulbs: 2, quality: 'low' });
  assert.ok(mesh(tree, 'tree-ribbon').geometry.attributes.position.array.every(Number.isFinite));
  assert.throws(() => tree.apply({ ...defaults, treeModel: 'inconnu' }), RangeError);
  assert.throws(() => tree.apply({ ...defaults, treeQuality: 'inconnue' }), RangeError);
  dispose(tree.root);
});
