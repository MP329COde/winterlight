import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { setWetness, WET_PROFILES } from '../src/wetness.js';

const sceneWith = material => { const scene = new THREE.Scene(); scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material)); return scene; };
const material = wet => { const m = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: .8 }); if (wet) m.userData.wet = wet; return m; };

test('pluie : chaque matière réagit à sa façon', () => {
  const cloth = material('absorbent'), leather = material('leather');
  setWetness(sceneWith(cloth), 1); setWetness(sceneWith(leather), 1);
  assert.ok(cloth.color.r < leather.color.r, 'le tissu fonce plus que le cuir');
  assert.equal(WET_PROFILES.absorbent.drops, 0);
  assert.ok(WET_PROFILES.leather.drops > 0);
});

test('pluie : à 0 la matière retrouve exactement son aspect sec', () => {
  const m = material('wood'), scene = sceneWith(m), color = m.color.getHex();
  setWetness(scene, .7); setWetness(scene, 0);
  assert.equal(m.roughness, .8);
  assert.equal(m.color.getHex(), color);
});

test('pluie : sans gouttes ni auréoles, le shader n’est pas modifié', () => {
  const m = material('leather');
  setWetness(sceneWith(m), 1, 0);
  assert.equal(Object.hasOwn(m, 'onBeforeCompile'), false);
  setWetness(sceneWith(m), 1, 1);
  assert.equal(Object.hasOwn(m, 'onBeforeCompile'), true);
});
