import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HANGING_HEIGHT, liftFor, restingLift } from '../src/resting.js';

test('pose : au pied, centré, suspendu, légèrement enfoncé', () => {
  assert.equal(restingLift(0, 1.2), 0);
  assert.equal(restingLift(-.04, .02), 0, 'trace dans la neige : laissée en place');
  assert.equal(restingLift(-.3, .3), .3, 'couronne centrée : posée sur son bord');
  assert.equal(restingLift(-.8, 0), HANGING_HEIGHT, 'suspension : accrochée en hauteur');
  assert.equal(restingLift(-3, 0), 3, 'longue suspension : le bas ne touche jamais le sol');
  assert.equal(restingLift(Infinity, -Infinity), 0);
});

test('pose : les halos additifs ne comptent pas dans la hauteur', () => {
  const holder = new THREE.Group();
  const solid = new THREE.Mesh(new THREE.BoxGeometry(.4, .4, .4), new THREE.MeshStandardMaterial());
  const halo = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true }));
  holder.add(solid, halo);
  assert.equal(liftFor(holder, 0), .2);
});
