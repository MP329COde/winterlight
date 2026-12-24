import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { beat, createParticles, pivot, setEffectsDetail } from '../src/motion-fx.js';
import { ELEMENT_TYPES, validateSceneData } from '../src/scene-data.js';
import { createSceneOverlay } from '../src/scene-overlay.js';

test('rendu allégé : la neige reste à demi-densité, les halos sont masqués', () => {
  const group = new THREE.Group(), points = Array.from({ length: 10 }, (_, i) => [i, 0, 0]);
  const flakes = createParticles('flake', points), halo = createParticles('halo', points);
  group.add(flakes, halo);
  setEffectsDetail(group, true);
  assert.deepEqual([flakes.visible, halo.visible, flakes.geometry.drawRange.count], [true, false, 5]);
  setEffectsDetail(group, false);
  assert.deepEqual([halo.visible, flakes.geometry.drawRange.count], [true, Infinity]);
});

test('geste rare et pivot : au repos la plupart du temps, sans déplacer les pièces', () => {
  assert.equal(beat(5, 10, 2), 0);
  assert.ok(beat(1, 10, 2) > .99);
  const parent = new THREE.Group(), part = new THREE.Object3D();
  part.position.set(1, 2, 3); parent.add(part);
  pivot(parent, [1, 1, 1], [part]);
  parent.updateMatrixWorld(true);
  assert.deepEqual(part.getWorldPosition(new THREE.Vector3()).toArray(), [1, 2, 3]);
});

test('mouvement facultatif : immobile par défaut, animé sur demande, lumière vacillante', () => {
  assert.equal(ELEMENT_TYPES.primitive.defaults.motion, 'none');
  const elements = [
    { id: 'fixe', type: 'primitive', position: [0, 0, 0], params: { shape: 'box' } },
    { id: 'tourne', type: 'primitive', position: [2, 0, 0], params: { shape: 'box', motion: 'spin' } },
    { id: 'lampe', type: 'light', position: [0, 2, 0], params: { motion: 'flicker', intensity: 6 } }
  ];
  const overlay = createSceneOverlay(new THREE.Scene(), { textures: null, settings: {},
    data: validateSceneData({ format: 1, id: 'mouvement', base: 'empty', label: { fr: 'Mouvement' }, elements }) });
  overlay.animate(3.3, {});
  const object = id => overlay.holder(id).children[0];
  assert.equal(object('fixe').rotation.y, 0);
  assert.ok(object('tourne').rotation.y > 1);
  assert.equal(object('tourne').castShadow, false);
  assert.equal(object('fixe').castShadow, true);
  const light = overlay.items.get('lampe').built.light;
  assert.ok(light.intensity > 4 && light.intensity < 8 && light.intensity !== 6);
  overlay.dispose();
});
