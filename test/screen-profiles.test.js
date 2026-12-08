import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCREENS_KEY, MAX_SCREENS, MAX_SCREENS_BYTES, defaultProfile, sanitiseProfile, isDefaultProfile, sanitiseScreens, parseScreens,
  serialiseScreens, loadScreens, saveScreens, setScreenProfile, resetScreenProfile, copyScreenProfile, applyScreenProfile,
  embedScreens, extractScreens, boundedNumber, screenPaused
} from '../src/screen-profiles.js';
import { looks, profiles, validateSettings } from '../src/settings.js';
import { wallpaperSettings } from '../src/host-rules.js';

const memory = (initial = {}) => {
  const data = { ...initial };
  return { getItem: key => data[key] ?? null, setItem: (key, value) => { data[key] = value; }, data };
};

test('un profil vide ou invalide donne le profil par défaut', () => {
  assert.deepEqual(sanitiseProfile(undefined), defaultProfile());
  assert.deepEqual(sanitiseProfile('x'), defaultProfile());
  assert.deepEqual(sanitiseProfile([1]), defaultProfile());
  assert.ok(isDefaultProfile(sanitiseProfile({ look: 'inconnu', quality: 'ultra', fps: 'vite', paused: 'oui', rotation: 'hourly' })));
});

test('les valeurs numériques sont bornées, arrondies et NaN devient « réglage général »', () => {
  assert.equal(boundedNumber(1000, 'fps'), 144);
  assert.equal(boundedNumber(1, 'fps'), 5);
  assert.equal(boundedNumber(30.6, 'fps'), 31);
  assert.equal(boundedNumber(.1, 'scale'), .25);
  assert.equal(boundedNumber(9, 'exposure'), 2.5);
  assert.equal(boundedNumber(-5, 'particles'), 0);
  assert.equal(boundedNumber(NaN, 'fps'), null);
  assert.equal(boundedNumber(Infinity, 'fps'), null);
  assert.equal(boundedNumber(true, 'fps'), null);
  assert.equal(boundedNumber('', 'fps'), null);
  assert.equal(boundedNumber('45', 'fps'), 45);
  assert.equal(sanitiseProfile({ particles: 0 }).particles, 0);
});

test('seuls des choix connus sont conservés', () => {
  const profile = sanitiseProfile({ look: 'frost', quality: 'economy', paused: true, rotation: 'off', pinned: 'forest' });
  assert.equal(profile.look, 'frost'); assert.equal(profile.quality, 'economy');
  assert.equal(profile.paused, true); assert.equal(profile.pinned, 'forest');
  assert.equal(sanitiseProfile({ look: 'custom' }).look, '');
  assert.equal(sanitiseProfile({ rotation: 'inherit', pinned: 'forest' }).pinned, '');
  assert.equal(sanitiseProfile({ rotation: 'off', pinned: '../etc' }).pinned, '');
  assert.equal(sanitiseProfile({ rotation: 'off', pinned: 'photo', pinnedPhoto: 3 }).pinnedPhoto, 3);
  assert.equal(sanitiseProfile({ rotation: 'off', pinned: 'photo', pinnedPhoto: -1 }).pinnedPhoto, null);
});

test('au plus 16 écrans, identifiants valides, profils par défaut omis, clés dangereuses ignorées', () => {
  const raw = {};
  for (let i = 0; i < 40; i++) raw[`m${i}`] = { paused: true };
  assert.equal(Object.keys(sanitiseScreens(raw)).length, MAX_SCREENS);
  const screens = sanitiseScreens(JSON.parse('{"a":{"paused":true},"b":{},"":{"paused":true},"__proto__":{"paused":true},"c\\u0000":{"paused":true}}'));
  assert.deepEqual(Object.keys(screens), ['a']);
  assert.equal(Object.getPrototypeOf(screens), Object.prototype);
  assert.equal(sanitiseScreens({ ['x'.repeat(129)]: { paused: true } })['x'.repeat(129)], undefined);
  assert.deepEqual(sanitiseScreens(null), {});
  assert.deepEqual(sanitiseScreens([1]), {});
});

test('JSON corrompu, trop gros ou mal formé : aucun profil', () => {
  assert.deepEqual(parseScreens('{pas du json'), {});
  assert.deepEqual(parseScreens(''), {});
  assert.deepEqual(parseScreens(null), {});
  assert.deepEqual(parseScreens('[1]'), {});
  assert.deepEqual(parseScreens(' '.repeat(MAX_SCREENS_BYTES + 1)), {});
  assert.deepEqual(loadScreens(memory({ [SCREENS_KEY]: '{oops' })), {});
  assert.deepEqual(loadScreens(null), {});
  assert.deepEqual(loadScreens({ getItem() { throw new Error('refusé'); } }), {});
});

test('enregistrement et relecture identiques ; un stockage qui refuse est signalé', () => {
  const storage = memory();
  const screens = setScreenProfile({}, 'DISPLAY1', { look: 'cozy', fps: 20, paused: true });
  assert.equal(saveScreens(storage, screens), true);
  assert.deepEqual(loadScreens(storage), screens);
  assert.ok(storage.data[SCREENS_KEY].length < MAX_SCREENS_BYTES);
  assert.equal(saveScreens({ setItem() { throw new Error('plein'); } }, screens), false);
  assert.ok(serialiseScreens(screens).length < 2000);
});

test('setScreenProfile fusionne, normalise et retire un profil redevenu par défaut', () => {
  let screens = setScreenProfile({}, 'a', { fps: 9999, look: 'frost' });
  assert.equal(screens.a.fps, 144);
  screens = setScreenProfile(screens, 'a', { look: '' });
  assert.equal(screens.a.look, ''); assert.equal(screens.a.fps, 144);
  screens = setScreenProfile(screens, 'a', { fps: null });
  assert.deepEqual(screens, {});
  assert.deepEqual(setScreenProfile({}, '__proto__', { paused: true }), {});
});

test('copier et réinitialiser', () => {
  let screens = setScreenProfile({}, 'a', { quality: 'economy', paused: true });
  screens = setScreenProfile(screens, 'c', { look: 'frost' });
  const copied = copyScreenProfile(screens, 'a', ['a', 'b', 'c']);
  assert.deepEqual(copied.b, copied.a); assert.deepEqual(copied.c, copied.a);
  assert.notEqual(copied.b, copied.a);
  const cleared = copyScreenProfile(copied, 'zzz', ['a', 'b']);
  assert.deepEqual(Object.keys(cleared), ['c']);
  assert.equal(resetScreenProfile(copied, 'a').a, undefined);
  assert.equal(screens.b, undefined);
});

test('le profil par défaut ne change aucun réglage', () => {
  const settings = validateSettings({});
  assert.equal(applyScreenProfile(settings, undefined), settings);
  assert.equal(applyScreenProfile(settings, {}), settings);
});

test('le profil se fusionne sur les réglages sans les modifier', () => {
  const settings = validateSettings({ look: 'natural', particles: 200 });
  const frozen = JSON.stringify(settings);
  const merged = applyScreenProfile(settings, { look: 'frost', quality: 'economy', particles: 30, exposure: 1.5 });
  assert.equal(JSON.stringify(settings), frozen);
  assert.equal(merged.look, 'frost');
  assert.equal(merged.colorTemperature, looks.frost.colorTemperature);
  assert.equal(merged.exposure, 1.5);
  assert.equal(merged.particles, 30);
  assert.equal(merged.maxPixels, profiles.economy.maxPixels);
  assert.equal(merged.profile, 'economy');
});

test('cadence et résolution d’écran sont des valeurs finales, bornées ensuite par wallpaperSettings', () => {
  const settings = validateSettings({ wallpaperFps: 30, wallpaperScale: 1, scale: 1, fps: 60 });
  const result = wallpaperSettings(applyScreenProfile(settings, { fps: 15, scale: .5 }), null);
  assert.equal(result.fps, 15);
  assert.equal(result.scale, .5);
  const high = wallpaperSettings(applyScreenProfile(settings, { fps: 60, scale: 1.25 }), null);
  assert.equal(high.fps, 60); assert.equal(high.scale, 1.25);
  // Sur batterie en mode économie, le profil ne contourne pas les limites.
  const battery = wallpaperSettings(applyScreenProfile({ ...settings, batteryMode: 'economy' }, { fps: 60, particles: 400 }), { onBattery: true });
  assert.ok(battery.fps <= profiles.economy.fps); assert.ok(battery.particles <= profiles.economy.particles);
});

test('rotation désactivée : l’écran garde la scène retenue, sinon la scène générale', () => {
  const settings = validateSettings({ scene: 'tree' });
  assert.equal(applyScreenProfile(settings, { rotation: 'off', pinned: 'forest' }).scene, 'forest');
  assert.equal(applyScreenProfile(settings, { rotation: 'off' }).scene, 'tree');
  assert.equal(applyScreenProfile(settings, { rotation: 'inherit', pinned: 'forest' }), settings);
  const photo = applyScreenProfile(settings, { rotation: 'off', pinned: 'photo', pinnedPhoto: 2 });
  assert.equal(photo.scene, 'photo'); assert.equal(photo.photoIndex, 2);
});

test('la pause d’écran se lit sur le profil', () => {
  assert.equal(screenPaused({ paused: true }), true);
  assert.equal(screenPaused({ paused: 'oui' }), false);
  assert.equal(screenPaused(undefined), false);
});

test('la synchronisation native joint les profils sans altérer les réglages validés', () => {
  const settings = validateSettings({ scene: 'forest' });
  const screens = setScreenProfile({}, 'a', { paused: true });
  const payload = JSON.parse(embedScreens(settings, screens));
  assert.deepEqual(extractScreens(payload), screens);
  assert.deepEqual(validateSettings(payload), settings);
  assert.deepEqual(extractScreens(JSON.parse(embedScreens(settings, {}))), {});
  assert.equal(extractScreens(settings), null);
  assert.equal(extractScreens(null), null);
  assert.deepEqual(extractScreens({ __screenProfiles: { a: { fps: 'x', paused: true }, b: 5 } }), { a: { ...defaultProfile(), paused: true } });
  assert.ok(embedScreens(settings, screens).length < 65536);
});
