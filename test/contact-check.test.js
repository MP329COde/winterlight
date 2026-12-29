import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { contactFaults } from '../src/contact-check.js';

const box = (name, y, size = .4) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshStandardMaterial());
  mesh.name = name; mesh.position.y = y;
  return mesh;
};

test('un objet posé passe, un objet qui flotte ou s’enfonce est signalé', () => {
  const scene = new THREE.Scene();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial());
  const posed = box('posé', .2), floating = box('flotte', .3), sunk = box('enfoncé', .1), hung = box('accroché', 2);
  posed.position.x = -2; floating.position.x = 0; sunk.position.x = 2; hung.position.z = 2;
  scene.add(floor, posed, floating, sunk, hung);
  const faults = contactFaults(scene, [posed, floating, sunk, hung]);
  assert.deepEqual(faults.map(f => [f.object.name, Math.round(f.gap * 100)]), [['flotte', 10], ['enfoncé', -10]]);
});
