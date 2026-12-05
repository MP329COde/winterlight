import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Texture } from 'three';
import { createForestScene } from '../src/forest-scene.js';
import { createWinterNightScene } from '../src/winter-night-scene.js';
import { createCabinEnvironment } from '../src/cabin-scene.js';
import { createWindowView } from '../src/window-view.js';
import { snowGroundHeight, snowSurfaceHeight } from '../src/snow.js';
import { TREE_MODELS } from '../src/tree-models.js';
import { createConiferGeometry } from '../src/conifer.js';

const atlas = new Texture();
const textures = { needles: () => atlas, moon: () => null, pbr: () => ({}) };
const isTree = mesh => mesh.name.startsWith('conifer:');

test('la forêt conserve ses essences extérieures entre LOD moyen et élevé, et allège la qualité basse', () => {
  const counts = [], populations = [];
  for (const quality of ['low', 'medium', 'high']) {
    const scene = new Scene(), forest = createForestScene(scene, { quality, textures });
    const batches = scene.children.filter(isTree);
    // Qualité basse (télé, téléphone) : un arbre sur deux au fond (64 + 90) et six essences au plus par rangée.
    assert.equal(batches.reduce((n, mesh) => n + mesh.count, 0), quality === 'low' ? 154 : 244);
    assert.ok(batches.every(mesh => mesh.isInstancedMesh && mesh.material[0].alphaTest > 0));
    const species = new Set(batches.map(mesh => mesh.name)).size, all = TREE_MODELS.filter(model => model.outdoor).length;
    if (quality === 'low') assert.ok(species <= 6 && species > 1, `${species} essences`);
    else assert.equal(species, all);
    const profiles = forest.snowObstacles.map(tree => tree.profile);
    assert.ok(new Set(profiles).size > 1);
    assert.ok(profiles.every(profile => TREE_MODELS.some(model => model.profile === profile && model.outdoor)));
    if (quality !== 'low') populations.push(batches.map(mesh => [mesh.name, [...mesh.instanceMatrix.array]]));
    counts.push(batches.reduce((n, mesh) => n + mesh.geometry.index.count * mesh.count, 0));
    forest.dispose();
  }
  assert.deepEqual(populations[0], populations[1]);
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2]);
});

test('les couronnes ont des rameaux tout autour du tronc, et pas un portrait orienté vers la caméra', () => {
  for (const model of [TREE_MODELS[0], TREE_MODELS[3], TREE_MODELS[31]]) {
    const geometry = createConiferGeometry(model, 'medium');
    const p = geometry.attributes.position;
    const quadrants = new Set();
    for (let i = 0; i < p.count; i++) {
      if (Math.hypot(p.getX(i), p.getZ(i)) > .08) quadrants.add(`${Math.sign(p.getX(i))}:${Math.sign(p.getZ(i))}`);
    }
    assert.equal(quadrants.size, 4);
    assert.ok(geometry.boundingSphere.radius > .4);
    assert.ok(geometry.groups.length >= 2);
    geometry.dispose();
  }
});

test('les arbres vus par une fenêtre se réduisent à la couronne opaque et au fût', () => {
  const geometry = createConiferGeometry(TREE_MODELS[1], 'medium', { crownOnly: true });
  assert.deepEqual(geometry.groups.map(group => group.materialIndex), [1, 3]);
  assert.ok(geometry.attributes.position.array.every(Number.isFinite));
  geometry.dispose();
});

test('les arbres plient sans déplacer leur pied ; cachés, ils ne bougent ni ne retiennent les flocons', () => {
  const scene = new Scene(), forest = createForestScene(scene, { textures, quality: 'low' });
  const first = scene.children.find(object => object.isInstancedMesh);
  const base = first.instanceMatrix.array.slice();
  forest.animateTrees(2, 1);
  assert.notDeepEqual(first.instanceMatrix.array, base);
  assert.deepEqual(first.instanceMatrix.array.slice(12, 15), base.slice(12, 15));
  forest.animateTrees(2, 0);
  assert.deepEqual(first.instanceMatrix.array, base);
  const obstacles = forest.snowObstacles, tree = obstacles[0];
  const surface = () => snowSurfaceHeight(tree.x, tree.z, obstacles);
  assert.ok(surface() >= tree.y + tree.height);
  forest.animateTrees(2, 1);
  forest.setTreesVisible(false);
  assert.equal(surface(), snowGroundHeight(tree.x, tree.z) + .05);
  const version = first.instanceMatrix.version;
  forest.animateTrees(3, -1);
  assert.equal(first.instanceMatrix.version, version);
  forest.setTreesVisible(true);
  assert.ok(surface() >= tree.y + tree.height);
  forest.dispose();
});

test('la neige rencontre le bord supérieur de la couronne mesurée, même si les rayons ne sont pas monotones', () => {
  const tree = { x: 0, y: 1, z: 0, height: 4, profile: [.3, .1, .25, .1, 0] };
  // À r = .175 de la hauteur, le bord supérieur est à mi-chemin des rangées 2 et 3.
  assert.equal(snowSurfaceHeight(.7, 0, [tree]), 3.5);
  assert.equal(snowSurfaceHeight(1.3, 0, [tree]), snowGroundHeight(1.3, 0) + .05);
});

test('masquer la lisière ne masque pas les fenêtres, le chalet ni le paysage', () => {
  for (const build of [
    scene => createWindowView(scene, textures, { wallZ: -4 }),
    scene => createCabinEnvironment(scene, { textures }),
    scene => createForestScene(scene, { textures }),
    scene => createWinterNightScene(scene, { textures })
  ]) {
    const scene = new Scene(), view = build(scene);
    const trees = scene.children.filter(isTree);
    const rest = scene.children.filter(object => !trees.includes(object)).map(object => [object, object.visible]);
    assert.ok(trees.length > 0);
    view.setTreesVisible(false);
    assert.ok(trees.every(tree => !tree.visible));
    assert.ok(rest.every(([object, visible]) => object.visible === visible));
    view.setTreesVisible(true);
    assert.ok(trees.every(tree => tree.visible));
    view.dispose();
  }
});
