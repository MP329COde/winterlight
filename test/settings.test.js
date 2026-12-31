import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, profiles, validateSettings, loadSettings, saveSettings, exportSettings, importSettings } from '../src/settings.js';
import { adaptPerformance } from '../src/performance.js';
import { createSnowBuffers, snowGroundHeight, snowSurfaceHeight, snowPosition, snowHeightField, snowDomain } from '../src/snow.js';

test('les profils réduisent réellement les budgets du rendu', () => {
  assert.ok(profiles.economy.fps < profiles.balanced.fps);
  assert.ok(profiles.economy.scale < profiles.balanced.scale);
  assert.ok(profiles.economy.particles < profiles.balanced.particles);
  assert.equal(profiles.economy.shadows, false);
});

test('adaptation progressive seulement après deux mesures lentes et dans les bornes', () => {
  const initial = { scale: .6, particles: 80, slowSamples: 0 };
  const limits = { scale: .6, particles: 80, snow: true };
  const slow = adaptPerformance(initial, 10, 30, limits);
  assert.equal(slow.scale, .6);
  assert.equal(adaptPerformance(slow, 30, 30, limits).slowSamples, 0);
  const reduced = adaptPerformance(slow, 10, 30, limits);
  assert.equal(reduced.scale, .5);
  // La définition garde sa netteté : les particules cèdent avant qu'elle ne descende davantage.
  const slowAgain = state => adaptPerformance(adaptPerformance(state, 10, 30, limits), 10, 30, limits);
  const fewer = slowAgain(reduced);
  assert.deepEqual([fewer.scale, fewer.particles], [.5, 40]);
  let minimum = fewer;
  for (let i = 0; i < 6; i++) minimum = slowAgain(minimum);
  assert.deepEqual([minimum.scale, minimum.particles], [.35, 0]);
  assert.equal(adaptPerformance({ scale: .35, particles: 0, slowSamples: 1 }, 10, 30, limits).particles, 0);
  assert.equal(adaptPerformance({ scale: .35, particles: 80, slowSamples: 1 }, 10, 30, { ...limits, snow: false }).particles, 80);
});

test('une machine à la peine passe à 30 images nettes avant de flouter davantage', () => {
  const limits = { scale: 1, fps: 60, snow: false, adaptMinScale: .5 };
  let state = { scale: 1, particles: 0, fps: 60 };
  const steps = [];
  for (let i = 0; i < 16; i++) { state = adaptPerformance(state, 10, 60, limits); if (i % 2) steps.push([state.scale, state.fps]); }
  assert.deepEqual(steps.slice(0, 6), [[.9, 60], [.8, 60], [.75, 60], [.75, 30], [.65, 30], [.55, 30]]);
});

test('la qualité remonte lentement et ne dépasse jamais les préférences', () => {
  const limits = { scale: .6, particles: 80, snow: true };
  let state = { scale: .5, particles: 60, slowSamples: 0, fastSamples: 0 };
  for (let i=0; i<5; i++) state = adaptPerformance(state, 30, 30, limits);
  assert.equal(state.particles, 60);
  assert.equal(adaptPerformance(state, 20, 30, limits).fastSamples, 0);
  state = adaptPerformance(state, 30, 30, limits);
  assert.equal(state.particles, 80);
  for (let i=0; i<24; i++) state = adaptPerformance(state, 30, 30, limits);
  assert.equal(state.scale, .6);
  assert.equal(state.particles, 80);
  let noSnow = { scale: .5, particles: 40, fastSamples: 5 };
  noSnow = adaptPerformance(noSnow, 30, 30, { ...limits, snow: false });
  assert.equal(noSnow.scale, .55);
  assert.equal(noSnow.particles, 40);
});

test('réduire les flocons réduit réellement les tampons tout en conservant les particules restantes', () => {
  const full = createSnowBuffers(400);
  const reduced = createSnowBuffers(40, full.positions, full.speeds, 'fireplace', full.sizes, full.phases);
  assert.equal(reduced.positions.byteLength, full.positions.byteLength / 10);
  assert.equal(reduced.speeds.byteLength, full.speeds.byteLength / 10);
  assert.deepEqual(reduced.positions, full.positions.slice(0, 120));
  assert.deepEqual(reduced.sizes, full.sizes.slice(0, 40));
  assert.deepEqual(reduced.phases, full.phases.slice(0, 40));
  const expanded = createSnowBuffers(60, reduced.positions, reduced.speeds, 'fireplace', reduced.sizes, reduced.phases);
  assert.deepEqual(expanded.speeds.slice(0, 40), reduced.speeds);
  assert.ok(expanded.speeds[59] > 0);
});

test('la neige varie en profondeur et repart au-dessus du terrain', () => {
  const snow = createSnowBuffers(100, undefined, undefined, 'forest');
  const depths = Array.from({ length: 100 }, (_, i) => snow.positions[i*3+2]);
  assert.ok(Math.min(...depths) < -10);
  assert.ok(Math.max(...depths) > 0);
  assert.ok(new Set(snow.sizes).size > 1);
  // Loi de chute (identique au vertex shader) : un flocon qui passe sous le sol repart en haut.
  const { top, bottom } = snowDomain('forest');
  snow.positions.set([2, bottom + .01, -4], 0);
  snow.speeds[0] = .5; snow.phases[0] = 0;
  const still = { fall: 0, drift: 0, time: 0 };
  assert.ok(Math.abs(snowPosition(snow, 0, 'forest', still).y - (bottom + .01)) < 1e-6);
  const wrapped = snowPosition(snow, 0, 'forest', { ...still, fall: .04 });
  assert.ok(Math.abs(wrapped.y - (top - .01)) < 1e-6);
  // Le vent fait dériver les flocons, qui reviennent de l'autre côté du volume.
  snow.positions[0] = 7.99;
  const drifted = snowPosition(snow, 0, 'forest', { ...still, drift: .02 });
  assert.ok(drifted.x < -7.9 && drifted.x >= -8);
  // Sur le terrain : un flocon sous la surface de neige n'est pas affiché (posé).
  const field = snowHeightField('forest', []);
  snow.positions.set([2, snowGroundHeight(2, -4) - .05, -4], 0);
  assert.equal(snowPosition(snow, 0, 'forest', still, field.floorAt).visible, false);
});

test('la neige animée sur le GPU ne dépend que de ses graines et d’accumulateurs globaux', () => {
  const snow = createSnowBuffers(50, undefined, undefined, 'cabin');
  const state = { fall: 3.7, drift: -1.2, time: 12.5 };
  const before = snow.positions.slice();
  const a = snowPosition(snow, 7, 'cabin', state), b = snowPosition(snow, 7, 'cabin', state);
  assert.deepEqual(a, b);
  assert.deepEqual(snow.positions, before);
  const domain = snowDomain('cabin');
  for (let i = 0; i < 50; i++) {
    const p = snowPosition(snow, i, 'cabin', state);
    assert.ok(p.y <= domain.top && p.y >= domain.bottom && p.x >= domain.minX && p.x <= domain.maxX);
  }
  // Mouvement continu : un petit pas de temps déplace peu le flocon (pas de saut).
  const p0 = snowPosition(snow, 3, 'cabin', state), p1 = snowPosition(snow, 3, 'cabin', { ...state, fall: state.fall + .01, time: state.time + 1 / 60 });
  if (p1.y < p0.y) assert.ok(p0.y - p1.y < .02);
});

test('la neige s’arrête approximativement sur les sapins plutôt que de les traverser', () => {
  const trees = [{ x: 2, z: -4, scale: 1 }];
  const surface = snowSurfaceHeight(2, -4, trees);
  assert.ok(surface > 3);
  assert.equal(snowSurfaceHeight(10, -4, trees), snowGroundHeight(10, -4) + .05);
  // La carte de hauteurs du shader reproduit la surface du sapin : un flocon qui la franchit
  // disparaît (posé) au lieu de traverser l'arbre.
  const field = snowHeightField('forest', trees);
  assert.ok(Math.abs(field.floorAt(2, -4) - surface) < .35);
  const snow = {
    positions: new Float32Array([2, surface + .01, -4]),
    speeds: new Float32Array([.5]), phases: new Float32Array([0])
  };
  const state = { fall: 0, drift: 0, time: 0 };
  const floorAt = (x, z) => snowSurfaceHeight(x, z, trees);
  assert.equal(snowPosition(snow, 0, 'forest', state, floorAt).visible, true);
  assert.equal(snowPosition(snow, 0, 'forest', { ...state, fall: .1 }, floorAt).visible, false);
});

test('les réglages invalides sont bornés et les valeurs manquantes restaurées', () => {
  const result = validateSettings({ fps: 500, scale: -1, particles: NaN, theme: 'bad', snow: 'false' });
  assert.equal(result.fps, 144);
  assert.equal(result.scale, .25);
  assert.equal(result.particles, defaults.particles);
  assert.equal(result.theme, defaults.theme);
  assert.equal(result.snow, defaults.snow);
  const scene = validateSettings({ fireStrength: 3, snowSpeed: -1, wind: 4, cameraAngle: -30 });
  assert.equal(scene.fireStrength, 2);
  assert.equal(scene.snowSpeed, 0);
  assert.equal(scene.wind, 1);
  assert.equal(scene.cameraAngle, -20);
  const forest = validateSettings({ scene: 'forest', aurora: false, stars: false });
  assert.equal(forest.scene, 'forest');
  assert.equal(forest.aurora, false);
  assert.equal(forest.stars, false);
  assert.equal(validateSettings({ scene: 'unknown', aurora: 'false' }).scene, defaults.scene);
  assert.equal(validateSettings({ aurora: 'false' }).aurora, defaults.aurora);
  assert.equal(validateSettings({ fog: false, fogDensity: 5 }).fog, false);
  assert.equal(validateSettings({ fogDensity: 5 }).fogDensity, .08);
  assert.equal(validateSettings({ fogDensity: -1 }).fogDensity, 0);
  assert.equal(validateSettings({}).fogDensity, defaults.fogDensity);
  assert.equal(validateSettings({ treeMotion: false }).treeMotion, false);
  assert.equal(validateSettings({ treeMotion: 'false' }).treeMotion, defaults.treeMotion);
  assert.equal(validateSettings({ scene: 'tree', treeQuality: 'low' }).scene, 'tree');
  assert.equal(validateSettings({ treeQuality: 'invalid' }).treeQuality, defaults.treeQuality);
  assert.equal(validateSettings({ scene: 'night', clouds: false }).scene, 'night');
  assert.equal(validateSettings({ clouds: false }).clouds, false);
  assert.equal(validateSettings({ clouds: 'false' }).clouds, defaults.clouds);
  assert.deepEqual(validateSettings({ favorites: ['night', 'night'] }).favorites, ['night']);
  assert.equal(validateSettings({ scene: 'photo', photoIndex: 15 }).scene, 'photo');
  assert.equal(validateSettings({ scene: 'cabin' }).scene, 'cabin');
  assert.equal(validateSettings({ cabinLight: 3 }).cabinLight, 2);
  assert.deepEqual(validateSettings({ favorites: ['cabin', 'cabin'] }).favorites, ['cabin']);
  assert.equal(validateSettings({ photoIndex: 99 }).photoIndex, 15);
  assert.equal(validateSettings({ photoIndex: -1 }).photoIndex, 0);
  assert.deepEqual(validateSettings({ favorites: ['tree', 'tree'] }).favorites, ['tree']);
  assert.equal(validateSettings({ wallpaperPaused: true }).wallpaperPaused, true);
  assert.equal(validateSettings({ wallpaperPaused: 'true' }).wallpaperPaused, false);
  assert.deepEqual(validateSettings({ favorites: ['forest', 'unknown', 'forest', 1, 'fireplace'] }).favorites, ['forest', 'fireplace']);
  assert.deepEqual(validateSettings({ favorites: 'forest' }).favorites, []);
});

test('les réglages persistent et un stockage corrompu ou indisponible est toléré', () => {
  let value;
  const storage = { getItem: () => value, setItem: (_, v) => { value = v; } };
  assert.equal(saveSettings(storage, { ...defaults, fps: 15 }), true);
  assert.equal(loadSettings(storage).fps, 15);
  value = '{';
  assert.deepEqual(loadSettings(storage), defaults);
  assert.equal(saveSettings({ setItem() { throw new Error('quota'); } }, defaults), false);
  assert.deepEqual(loadSettings({ getItem() { throw new Error('blocked'); } }), defaults);
});

test('la sauvegarde versionnée restaure les préférences et refuse les formats inconnus', () => {
  const saved = { ...defaults, scene: 'forest', favorites: ['forest'], scale: .5 };
  assert.deepEqual(importSettings(exportSettings(saved)), saved);
  assert.throws(() => importSettings('{'), SyntaxError);
  assert.throws(() => importSettings(JSON.stringify({ format: 'winterlight-settings', version: 2, settings: saved })));
  assert.throws(() => importSettings(JSON.stringify({ format: 'winterlight-settings', version: 1, settings: { ...saved, version: 2 } })));
  assert.throws(() => importSettings(JSON.stringify({ format: 'winterlight-settings', version: 1, settings: [] })));
  const modified = JSON.parse(exportSettings(saved));
  modified.settings.scale = 999;
  assert.equal(importSettings(JSON.stringify(modified)).scale, 1.5);
});

test('répartition du fond : valeur validée, défaut « Dupliquer »', () => {
  assert.equal(validateSettings({}).wallpaperLayout, 'duplicate');
  assert.equal(validateSettings({ wallpaperLayout: 'span' }).wallpaperLayout, 'span');
  assert.equal(validateSettings({ wallpaperLayout: 'perScreen' }).wallpaperLayout, 'perScreen');
  assert.equal(validateSettings({ wallpaperLayout: 'mirror' }).wallpaperLayout, 'duplicate');
});

test('réglages antérieurs avec scènes par écran : répartition « Une scène par écran » conservée', () => {
  const legacy = validateSettings({ wallpaperScenes: { 'Écran 1': 'fireplace' } });
  assert.equal(legacy.wallpaperLayout, 'perScreen');
  assert.equal(validateSettings({ wallpaperScenes: {} }).wallpaperLayout, 'duplicate');
  assert.equal(validateSettings({ wallpaperLayout: 'duplicate', wallpaperScenes: { 'Écran 1': 'fireplace' } }).wallpaperLayout, 'duplicate');
});

test('l’adaptation coupe l’occlusion ambiante avant de réduire la définition', () => {
  const limits = { scale: 1, particles: 80, snow: true, ao: true };
  let state = { scale: 1, particles: 80 };
  for (let i = 0; i < 2; i++) state = adaptPerformance(state, 10, 60, limits);
  assert.equal(state.ao, false);
  assert.equal(state.scale, 1);
  for (let i = 0; i < 2; i++) state = adaptPerformance(state, 10, 60, limits);
  assert.equal(state.scale, .9);
  for (let i = 0; i < 12; i++) state = adaptPerformance(state, 60, 60, limits);
  assert.equal(state.ao, false, 'pas de retour automatique : éviterait d’osciller');
});

test('l’adaptation respecte ce que l’utilisateur refuse de réduire', () => {
  const limits = { scale: 1, particles: 80, snow: true, ao: true, fps: 60, adaptAo: false, adaptSnow: false, adaptFps: false, adaptMinScale: .8 };
  let state = { scale: 1, particles: 80, fps: 60 };
  for (let i = 0; i < 20; i++) state = adaptPerformance(state, 5, 60, limits);
  assert.deepEqual([state.scale, state.particles, state.fps, state.ao], [.8, 80, 60, undefined]);
  for (let i = 0; i < 20; i++) state = adaptPerformance(state, 5, 60, { ...limits, adaptScale: false, adaptSnow: true });
  assert.equal(state.scale, .8);
  assert.equal(state.particles, 0);
});
