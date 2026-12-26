import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { heightBelow, indexable } from '../src/height-index.js';

function byRay(mesh, x, z, fromY) {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, fromY, z), new THREE.Vector3(0, -1, 0), 0, 200);
  for (const hit of ray.intersectObject(mesh, false)) if (Math.abs(hit.face.normal.clone().transformDirection(mesh.matrixWorld).y) > .45) return hit.point.y;
  return null;
}

test('la hauteur par cases est celle du lancer de rayon', () => {
  const ground = new THREE.PlaneGeometry(30, 24, 40, 40).rotateX(-Math.PI / 2), at = ground.attributes.position;
  for (let i = 0; i < at.count; i++) at.setY(i, Math.sin(at.getX(i) * .7) * Math.cos(at.getZ(i) * .4));
  const shapes = [ground, new THREE.SphereGeometry(4, 40, 30), new THREE.TorusKnotGeometry(3, .8, 90, 12).toNonIndexed()];
  let hits = 0;
  for (const geometry of shapes) for (const side of [THREE.FrontSide, THREE.DoubleSide, THREE.BackSide]) for (const flip of [1, -1]) {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side }));
    mesh.position.set(1.2, .4, -2); mesh.rotation.set(.1, .8, -.05); mesh.scale.set(flip * 1.1, 1.1, 1.1); mesh.updateMatrixWorld();
    assert.ok(indexable(mesh));
    for (let i = 0; i < 150; i++) {
      const x = Math.sin(i * 12.9) * 9, z = Math.cos(i * 7.3) * 9, fromY = i % 3 ? 50 : .3;
      const expected = byRay(mesh, x, z, fromY), found = heightBelow(mesh, x, z, fromY);
      assert.equal(found === null, expected === null, `${geometry.type} ${side} ${flip} (${x}, ${z})`);
      if (expected !== null) { hits++; assert.ok(Math.abs(found - expected) < 1e-3, `${found} au lieu de ${expected}`); }
    }
  }
  assert.ok(hits > 500);
});

test('l’index suit un maillage déplacé ou déformé', () => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(10, 10, 20, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld();
  assert.ok(Math.abs(heightBelow(mesh, 1, 1)) < 1e-6);
  mesh.position.y = 2; mesh.updateMatrixWorld();
  assert.ok(Math.abs(heightBelow(mesh, 1, 1) - 2) < 1e-6);
  const at = mesh.geometry.attributes.position;
  for (let i = 0; i < at.count; i++) at.setY(i, 1);
  at.needsUpdate = true;
  assert.ok(Math.abs(heightBelow(mesh, 1, 1) - 3) < 1e-6);
});
