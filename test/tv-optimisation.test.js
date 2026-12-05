import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { adaptPerformance, FPS_TIERS } from '../src/performance.js';
import { defaults, profiles, validateSettings, liteRendering, tvDevice, loadSettings } from '../src/settings.js';
import { mergeStaticMeshes } from '../src/static-merge.js';
import { isTvUrl } from '../src/tv-mode.js';

test('le profil télé est valide, allégé et adaptatif', () => {
  assert.deepEqual(validateSettings({ ...defaults, ...profiles.tv }), { ...validateSettings(defaults), ...profiles.tv });
  assert.equal(profiles.tv.fps, 30);
  assert.equal(profiles.tv.automatic, true);
  assert.ok(liteRendering(profiles.tv) && liteRendering(profiles.economy) && !liteRendering(profiles.balanced));
});

test('un téléviseur reçoit le profil télé par défaut, un ordinateur non', () => {
  for (const userAgent of ['Mozilla/5.0 (SMART-TV; Linux; Tizen 6.5) AppleWebKit/537.36', 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36',
    'Mozilla/5.0 (Linux; Android 11; BRAVIA 4K) AppleWebKit/537.36', 'Mozilla/5.0 (X11; Linux armv7l) CrKey/1.56']) {
    assert.ok(tvDevice({ navigator: { userAgent } }), userAgent);
  }
  assert.ok(!tvDevice({ navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15' } }));
  const storage = { getItem: () => null };
  const original = globalThis.navigator;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Mozilla/5.0 (SMART-TV; Tizen 7.0)' } });
  try { assert.equal(loadSettings(storage).profile, 'tv'); }
  finally { Object.defineProperty(globalThis, 'navigator', { configurable: true, value: original }); }
});

test('l’adaptation baisse la cadence par paliers en dernier recours, puis la rétablit', () => {
  const limits = { scale: .7, particles: 0, snow: false, fps: 30 };
  let state = { scale: .35, particles: 0, fps: 30, slowSamples: 0, fastSamples: 0 };
  for (let i = 0; i < 2; i++) state = adaptPerformance(state, 12, 30, limits);
  assert.equal(state.fps, 20);
  for (let i = 0; i < 2; i++) state = adaptPerformance(state, 9, 20, limits);
  assert.equal(state.fps, 15);
  for (let i = 0; i < 4; i++) state = adaptPerformance(state, 5, 15, limits);
  assert.equal(state.fps, 15, 'jamais sous 15 i/s');
  // Retour : la définition remonte d'abord, la cadence ensuite, sans dépasser la demande.
  state = { ...state, scale: .7 };
  for (let i = 0; i < 6; i++) state = adaptPerformance(state, 15, 15, limits);
  assert.equal(state.fps, 20);
  for (let i = 0; i < 6; i++) state = adaptPerformance(state, 20, 20, limits);
  assert.equal(state.fps, 30);
  for (let i = 0; i < 12; i++) state = adaptPerformance(state, 30, 30, limits);
  assert.equal(state.fps, 30);
  assert.ok(FPS_TIERS.includes(state.fps));
});

test('très en dessous de la cible, la définition baisse deux fois plus vite', () => {
  const limits = { scale: .7, particles: 0, snow: false, fps: 30 };
  let state = { scale: .7, particles: 0, fps: 30, slowSamples: 0, fastSamples: 0 };
  for (let i = 0; i < 2; i++) state = adaptPerformance(state, 8, 30, limits);
  assert.equal(state.scale, .5);
});

test('le mode télé ne s’active que sur demande explicite', () => {
  assert.ok(isTvUrl('', '#tv'));
  assert.ok(!isTvUrl('', ''));
});

function cabin() {
  const group = new THREE.Group();
  group.position.set(3, 0, -2); group.rotation.y = .4;
  const wood = new THREE.MeshStandardMaterial(), end = new THREE.MeshStandardMaterial(), glass = new THREE.MeshStandardMaterial({ transparent: true });
  for (let i = 0; i < 6; i++) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), wood);
    box.position.set(i, 0, 0); group.add(box);
  }
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, 2, 8), [wood, end, end]);
    log.position.set(0, i * .4, 1); log.rotation.z = Math.PI / 2; group.add(log);
  }
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glass); group.add(pane);
  const named = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), wood); named.name = 'cabin-part'; group.add(named);
  const animated = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), wood); animated.onBeforeRender = () => {}; group.add(animated);
  return { group, wood, end, glass };
}

test('la fusion des maillages immobiles réduit les appels de dessin sans bouger la géométrie', () => {
  const { group } = cabin();
  const before = new THREE.Box3().setFromObject(group, true);
  const meshes = () => { let n = 0; group.traverse(o => { if (o.isMesh) n += Array.isArray(o.material) ? o.geometry.groups.length : 1; }); return n; };
  const calls = meshes();
  const saved = mergeStaticMeshes(group);
  assert.ok(saved > 0);
  assert.ok(meshes() < calls, `${meshes()} < ${calls}`);
  group.updateWorldMatrix(true, true);
  const after = new THREE.Box3().setFromObject(group, true);
  for (const key of ['min', 'max']) for (const axis of ['x', 'y', 'z']) assert.ok(Math.abs(before[key][axis] - after[key][axis]) < 1e-4, `${key}.${axis} ${before[key][axis]} ${after[key][axis]}`);
  // Nommé, animé et transparent restent intacts.
  assert.ok(group.getObjectByName('cabin-part'));
  let animated = 0, transparent = 0;
  group.traverse(o => { if (o.isMesh && o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) animated++; if (o.isMesh && o.material.transparent) transparent++; });
  assert.equal(animated, 1);
  assert.equal(transparent, 1);
});

test('fusionner deux fois ne change plus rien', () => {
  const { group } = cabin();
  mergeStaticMeshes(group);
  let count = 0; group.traverse(() => count++);
  assert.equal(mergeStaticMeshes(group), 0);
  let again = 0; group.traverse(() => again++);
  assert.equal(again, count);
});
