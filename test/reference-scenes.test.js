import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { referenceScenes, referenceFor, sceneKind, createReferenceElements } from '../src/reference-scenes.js';
import { defaults } from '../src/settings.js';

const textures = { pbr: () => ({}), needles: () => null };

test('chaque ancienne référence possède une composition 3D distincte et un cadrage valide', () => {
  assert.equal(referenceScenes.length, 16);
  assert.equal(new Set(referenceScenes.map(recipe => recipe.kind)).size, 16);
  for (let photoIndex = 0; photoIndex < referenceScenes.length; photoIndex++) {
    const settings = { ...defaults, scene: 'photo', photoIndex };
    const recipe = referenceFor(settings);
    assert.ok(['forest', 'night', 'cabin'].includes(sceneKind(settings)));
    assert.equal(recipe.camera.length, 6);
    const scene = new THREE.Scene();
    const elements = createReferenceElements(scene, textures, recipe, { quality: 'low',
      fireplace: recipe.scene === 'cabin' ? {} : undefined });
    elements.apply(settings);
    let meshes = 0;
    elements.root.traverseVisible(object => { if (object.isMesh) meshes++; });
    assert.ok(meshes > 0, recipe.name);
    assert.equal(scene.background, null);
    elements.dispose();
  }
  assert.equal(referenceFor(defaults), null);
  assert.equal(sceneKind(defaults), 'fireplace');
});

test('les lumières et sapins ajoutés aux décors restent indépendamment amovibles', () => {
  const scene = new THREE.Scene();
  const elements = createReferenceElements(scene, textures, referenceScenes[4], { quality: 'low' });
  const visibleLights = () => {
    const lights = [];
    scene.traverseVisible(object => { if (object.isPointLight) lights.push(object); });
    return lights;
  };
  elements.apply({ ...defaults, landscapeTrees: true, lights: true });
  assert.ok(visibleLights().length > 0);
  const treeBytes = elements.branchMatrixBytes;
  assert.ok(treeBytes > 0);
  elements.apply({ ...defaults, landscapeTrees: false, lights: false });
  assert.equal(visibleLights().length, 0);
  assert.equal(elements.branchMatrixBytes, treeBytes);
  assert.ok(elements.root.children.find(object => object.name === 'chalet-building').visible);
  elements.dispose();
});
