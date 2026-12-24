import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { releaseSceneGpu } from '../src/scene-gpu.js';

test('la scène cachée libère géométries et textures, une fois chacune, sans toucher aux cibles de rendu', () => {
  const scene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry(), map = new THREE.Texture(), target = new THREE.WebGLRenderTarget(4, 4);
  const material = new THREE.MeshStandardMaterial({ map, envMap: target.texture });
  scene.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material));
  const freed = [];
  geometry.addEventListener('dispose', () => freed.push('geometry'));
  map.addEventListener('dispose', () => freed.push('map'));
  target.texture.addEventListener('dispose', () => freed.push('target'));
  const emptied = new THREE.DataTexture(null, 4, 4);
  material.normalMap = emptied;
  emptied.addEventListener('dispose', () => freed.push('sans copie'));
  assert.equal(releaseSceneGpu(scene), 2);
  assert.deepEqual(freed, ['geometry', 'map']);
});
