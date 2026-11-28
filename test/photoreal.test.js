import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, looks, profiles, validateSettings, importSettings, exportSettings } from '../src/settings.js';
import { buildPbr, generators, tileNoise, fbm, textureCacheBytes, TextureLibrary } from '../src/textures.js';
import { coniferCards } from '../src/conifer.js';

test('les réglages photoréalistes ont des valeurs par défaut valides et sont bornés', () => {
  const v = validateSettings({});
  assert.equal(v.toneMapping, 'agx');
  assert.equal(v.look, 'natural');
  assert.equal(validateSettings({ exposure: 99 }).exposure, 2.5);
  assert.equal(validateSettings({ exposure: -1 }).exposure, .3);
  assert.equal(validateSettings({ toneMapping: 'reinhard' }).toneMapping, 'agx');
  assert.equal(validateSettings({ ornamentPalette: 'rose' }).ornamentPalette, 'rose');
  assert.equal(validateSettings({ antialias: 'taa' }).antialias, defaults.antialias);
  assert.equal(validateSettings({ bloom: 'yes' }).bloom, defaults.bloom);
  assert.equal(validateSettings({ grain: Number.NaN }).grain, defaults.grain);
});

test('les ambiances et profils ne contiennent que des valeurs acceptées', () => {
  for (const [name, look] of Object.entries(looks)) {
    assert.deepEqual(validateSettings({ ...defaults, ...look }), { ...validateSettings(defaults), ...look }, name);
  }
  for (const [name, profile] of Object.entries(profiles)) {
    assert.deepEqual(validateSettings({ ...defaults, ...profile }), { ...validateSettings(defaults), ...profile }, name);
  }
  assert.equal(profiles.economy.bloom, false);
  assert.equal(profiles.economy.ao, false);
  assert.equal(profiles.ultra.antialias, 'msaa');
});

test('une ancienne sauvegarde sans réglages photoréalistes reste importable', () => {
  const old = JSON.stringify({ format: 'winterlight-settings', version: 1, settings: { version: 1, scene: 'night', fps: 24 } });
  const restored = importSettings(old);
  assert.equal(restored.scene, 'night');
  assert.equal(restored.exposure, defaults.exposure);
  const roundTrip = importSettings(exportSettings({ ...defaults, look: 'vintage', ...looks.vintage }));
  assert.equal(roundTrip.look, 'vintage');
  assert.equal(roundTrip.grain, looks.vintage.grain);
});

test('le bruit procédural est déterministe et raccordable', () => {
  assert.equal(tileNoise(1.3, 2.7, [8, 8], 4), tileNoise(1.3, 2.7, [8, 8], 4));
  assert.ok(Math.abs(tileNoise(.25, .5, [8, 8]) - tileNoise(8.25, .5, [8, 8])) < 1e-12);
  assert.ok(Math.abs(fbm(0, .3, [4, 4]) - fbm(4, .3, [4, 4])) < 1e-9);
});

test('les textures PBR produisent albédo, normales et rugosité cohérents', () => {
  for (const kind of Object.keys(generators)) {
    const data = generators[kind](32, {});
    assert.equal(data.albedo.length, 32*32*4, kind);
    assert.equal(data.normal.length, 32*32*4, kind);
    // Normales orientées vers l'extérieur (composante z positive).
    for (let i = 0; i < data.normal.length; i += 4) assert.ok(data.normal[i+2] >= 127, kind);
    const distinct = new Set(Array.from(data.albedo.filter((_, i) => i % 4 === 0))).size;
    assert.ok(distinct > 4, `${kind} doit présenter des variations`);
  }
  const flat = buildPbr(8, () => [.5, .5, .5, 0, .5]);
  assert.ok(flat.normal.every((v, i) => i % 4 !== 2 || v === 255));
});

test('la bibliothèque de textures libère ses textures et le cache reste borné', () => {
  const library = new TextureLibrary('low');
  const set = library.pbr('plaster', {}, [3, 2]);
  assert.equal(set.map.repeat.x, 3);
  let disposed = 0;
  Object.values(set).forEach(texture => texture.addEventListener('dispose', () => disposed++));
  library.dispose();
  assert.equal(disposed, 3);
  for (let seed = 0; seed < 50; seed++) new TextureLibrary('high').pbr('plaster', { seed });
  assert.ok(textureCacheBytes() <= 32 * 1024 * 1024);
});

test('les cartes de conifère restent dans l’enveloppe de l’arbre', () => {
  const cards = coniferCards({ cards: 200, height: 3.6, radius: 1.05, seed: 3 });
  assert.equal(cards.length, 200);
  for (const m of cards) {
    const e = m.elements;
    assert.ok(e[13] > .4 && e[13] < 3.6);
    assert.ok(Math.hypot(e[12], e[14]) < 1e-9);
  }
});
