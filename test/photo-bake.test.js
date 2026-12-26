import { join, resolve as systemPath } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BAKE_PRESETS, accumulate, aspectMatches, bakeKey, bakeSize, createManifest, jitterOffsets, loopBlend,
  parseCatalog, parseShard, photographicSettings, pickVariant, rawFrameCount, resolve, settingsDistance, shardItems,
  localLoopFresh, sceneStamp, shutterTimes, validManifest, visualKey, visualSettings } from '../src/photo-bake.js';
import { SCENES, defaults, validateSettings } from '../src/settings.js';
import { referenceScenes } from '../src/reference-scenes.js';
import { servePath } from '../vite.config.js';

test('le mode photographique est le rendu par défaut et ses réglages sont validés', () => {
  const settings = validateSettings({});
  assert.equal(settings.renderMode, 'photographic');
  assert.equal(settings.bakeQuality, 'standard');
  assert.equal(validateSettings({ renderMode: 'cinema', bakeQuality: 'ultra' }).renderMode, 'photographic');
  assert.equal(validateSettings({ renderMode: 'realtime', bakeQuality: 'final' }).bakeQuality, 'final');
});

test('le précalcul force la meilleure qualité et remplace l’anticrénelage temps réel', () => {
  const settings = photographicSettings({ ...defaults, treeQuality: 'low', textureQuality: 'low', antialias: 'msaa', automatic: true, particles: 40 });
  assert.equal(settings.treeQuality, 'high');
  assert.equal(settings.textureQuality, 'high');
  assert.equal(settings.shadowQuality, 'high');
  assert.equal(settings.antialias, 'off');
  assert.equal(settings.automatic, false);
  assert.equal(settings.particles, 240);
});

test('la clé de précalcul ne dépend que de ce qui change l’image', () => {
  const base = bakeKey(defaults);
  assert.match(base, /^fireplace-standard-[0-9a-f]{8}$/);
  assert.equal(bakeKey({ ...defaults, audioMaster: 0, fps: 120, language: 'en', profile: 'ultra', theme: 'system' }), base);
  // Les réglages de qualité sont de toute façon portés au maximum.
  assert.equal(bakeKey({ ...defaults, treeQuality: 'low', textureQuality: 'low' }), base);
  assert.notEqual(bakeKey({ ...defaults, cameraAngle: 5 }), base);
  assert.notEqual(bakeKey({ ...defaults, lightAnimation: 'chase' }), base);
  assert.notEqual(bakeKey(defaults, 'final'), base);
  const shuffled = Object.fromEntries(Object.entries(defaults).reverse());
  assert.equal(bakeKey(shuffled), base);
});

test('la définition respecte la proportion et le budget de pixels', () => {
  const { width, height } = bakeSize(3840, 2160, BAKE_PRESETS.standard.megapixels);
  assert.ok(width * height <= 2.1e6 * 1.01);
  assert.ok(Math.abs(width / height - 16 / 9) < .01);
  assert.equal(width % 2, 0); assert.equal(height % 2, 0);
  assert.deepEqual(bakeSize(800, 600, 2.1), { width: 800, height: 600 });
  assert.throws(() => bakeSize(0, 600, 1), RangeError);
});

test('l’échantillonnage couvre le pixel et l’obturateur', () => {
  const offsets = jitterOffsets(16);
  assert.equal(new Set(offsets.map(o => o.join())).size, 16);
  for (const [x, y] of offsets) { assert.ok(x >= -.5 && x < .5); assert.ok(y >= -.5 && y < .5); }
  const meanX = offsets.reduce((s, [x]) => s + x, 0) / 16;
  assert.ok(Math.abs(meanX) < .05);
  const times = shutterTimes(10, 24, 8, .5);
  assert.ok(times.every((t, i) => i === 0 || t > times[i - 1]));
  assert.ok(Math.abs((times[0] + times[7]) / 2 - 10 / 24) < 1e-9);
  assert.ok(times[7] - times[0] < .5 / 24);
  // Les sous-images de deux images successives ne se chevauchent pas.
  assert.ok(shutterTimes(11, 24, 8, .5)[0] > times[7]);
});

test('la boucle se referme sans saut', () => {
  const { frames, overlap, total } = rawFrameCount(BAKE_PRESETS.standard);
  assert.equal(frames, 144); assert.equal(total, frames + overlap);
  assert.deepEqual(loopBlend(overlap, frames, overlap), [{ index: overlap, weight: 1 }]);
  for (let i = 0; i < overlap; i++) {
    const parts = loopBlend(i, frames, overlap);
    assert.equal(parts.reduce((s, p) => s + p.weight, 0), 1);
    assert.equal(parts[0].index, frames + i);
  }
  // La première image vient surtout de la suite de la dernière, la dernière du raccord surtout du début.
  assert.ok(loopBlend(0, frames, overlap)[0].weight > .9);
  assert.ok(loopBlend(overlap - 1, frames, overlap)[1].weight > .9);
  assert.throws(() => loopBlend(frames, frames, overlap), RangeError);
});

test('l’accumulation se fait en lumière linéaire et revient en sRGB', () => {
  const black = new Uint8Array([0, 0, 0, 255]), white = new Uint8Array([255, 255, 255, 255]);
  const target = new Float32Array(4);
  accumulate(target, black); accumulate(target, white);
  const mixed = resolve(target, 1, 1, 2);
  // La moitié de la lumière vaut 188 en sRGB et non 128 : c'est ce que voit un capteur.
  assert.ok(Math.abs(mixed[0] - 188) <= 1, String(mixed[0]));
  assert.equal(mixed[3], 255);
  const same = new Float32Array(4);
  accumulate(same, new Uint8Array([37, 120, 201, 255]), 3);
  assert.deepEqual([...resolve(same, 1, 1, 3)], [37, 120, 201, 255]);
  // Retournement vertical des lignes lues par WebGL.
  const rows = new Float32Array(8);
  accumulate(rows, new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]));
  assert.deepEqual([...resolve(rows, 1, 2, 1, true)], [0, 0, 255, 255, 255, 0, 0, 255]);
  assert.throws(() => accumulate(new Float32Array(4), new Uint8Array(8)), RangeError);
});

test('le manifeste décrit une boucle vidéo complète et contrôle sa proportion', () => {
  const manifest = createManifest({ key: 'tree-0', variant: 'tree', scene: 'tree', preset: 'standard', width: 1920, height: 1080, frames: 144, settings: {} });
  assert.ok(validManifest(manifest));
  assert.equal(manifest.video, 'loop.mp4');
  assert.equal(manifest.poster, 'poster.webp');
  assert.equal(manifest.codec, 'avc1');
  assert.equal(manifest.duration, 6);
  assert.equal(manifest.camera, 'fixed');
  assert.ok(!validManifest({ ...manifest, video: '../secret.mp4' }));
  assert.ok(!validManifest({ ...manifest, video: 'loop.webm' }));
  assert.ok(!validManifest({ ...manifest, format: 1 }));
  assert.throws(() => createManifest({ ...manifest, preset: 'ultra' }), RangeError);
  assert.ok(aspectMatches(manifest, 2560, 1440));
  assert.ok(!aspectMatches(manifest, 1080, 1920));
});

const catalogJson = JSON.parse(readFileSync(new URL('../content/bake-catalog.json', import.meta.url), 'utf8'));

test('le catalogue livré couvre chaque scène et chaque composition de référence', () => {
  const catalog = parseCatalog(catalogJson, validateSettings, SCENES);
  assert.equal(catalog.preset, 'final');
  assert.deepEqual([catalog.width, catalog.height], [2560, 1440]);
  for (const scene of SCENES) assert.ok(catalog.variants.some(variant => variant.scene === scene), scene);
  const photos = catalog.variants.filter(variant => variant.scene === 'photo');
  assert.equal(photos.length, referenceScenes.length);
  photos.forEach((variant, i) => {
    assert.equal(variant.settings.photoIndex, i);
    assert.equal(variant.settings.skyMood, referenceScenes[i].mood);
  });
  // Chaque variante produit une image différente : aucune boucle n'est calculée deux fois.
  assert.equal(new Set(catalog.variants.map(variant => visualKey(variant.settings))).size, catalog.variants.length);
});

test('un catalogue invalide est refusé avec un message explicite', () => {
  const ok = { format: 1, preset: 'draft', size: '640x360', variants: [{ id: 'tree', scene: 'tree', settings: {} }] };
  assert.equal(parseCatalog(ok, validateSettings, SCENES).variants[0].settings.renderMode, 'photographic');
  assert.throws(() => parseCatalog({ ...ok, format: 2 }, validateSettings), /format/);
  assert.throws(() => parseCatalog({ ...ok, preset: 'ultra' }, validateSettings), /préréglage/);
  assert.throws(() => parseCatalog({ ...ok, size: '640' }, validateSettings), /définition/);
  assert.throws(() => parseCatalog({ ...ok, variants: [] }, validateSettings), /aucune/);
  assert.throws(() => parseCatalog({ ...ok, variants: [ok.variants[0], ok.variants[0]] }, validateSettings), /double/);
  assert.throws(() => parseCatalog({ ...ok, variants: [{ id: '../x', scene: 'tree' }] }, validateSettings), /identifiant/);
  assert.throws(() => parseCatalog({ ...ok, variants: [{ id: 'x', scene: 'mars' }] }, validateSettings, SCENES), /scène/);
});

test('la répartition CI attribue chaque variante à un seul job', () => {
  const items = Array.from({ length: 21 }, (_, i) => i);
  const parts = [1, 2, 3, 4].map(index => shardItems(items, { index, count: 4 }));
  assert.deepEqual(parts.flat().sort((a, b) => a - b), items);
  assert.ok(parts.every(part => part.length >= 5 && part.length <= 6));
  assert.deepEqual(parseShard('2/6'), { index: 2, count: 6 });
  assert.deepEqual(parseShard(undefined), { index: 1, count: 1 });
  for (const bad of ['0/3', '4/3', '1', 'a/b', '1/0']) assert.throws(() => parseShard(bad), RangeError, bad);
});

test('la clé visuelle ignore le préréglage et ce qui ne change pas l’image', () => {
  const base = visualKey(defaults);
  assert.match(base, /^fireplace-[0-9a-f]{8}$/);
  assert.equal(visualKey({ ...defaults, bakeQuality: 'final', fps: 120, language: 'en', treeQuality: 'low' }), base);
  assert.notEqual(visualKey({ ...defaults, ornamentPalette: 'nordic' }), base);
});

test('l’application diffuse la boucle exacte, sinon la plus proche de la même scène', () => {
  const entry = settings => ({ visualKey: visualKey(settings), scene: settings.scene, settings: visualSettings(settings) });
  const tree = validateSettings({ scene: 'tree' });
  const forest = validateSettings({ scene: 'forest' });
  const photos = [0, 1, 2].map(photoIndex => validateSettings({ scene: 'photo', photoIndex, skyMood: referenceScenes[photoIndex].mood }));
  const entries = [entry(tree), entry(forest), ...photos.map(entry)];
  assert.deepEqual(pickVariant(entries, tree), { entry: entries[0], exact: true });
  const changed = pickVariant(entries, { ...tree, ornamentPalette: 'nordic', fps: 60 });
  assert.equal(changed.entry, entries[0]);
  assert.equal(changed.exact, false);
  assert.equal(changed.distance, 1);
  // Décor de référence : même composition, même si l'ambiance diffère.
  const photo = pickVariant(entries, { ...photos[2], skyMood: 'dusk' });
  assert.equal(photo.entry.settings.photoIndex, 2);
  assert.equal(pickVariant(entries, validateSettings({ scene: 'cabin' })), null);
  assert.equal(settingsDistance({ a: 1, b: [1] }, { a: 1, b: [1] }), 0);
  assert.equal(settingsDistance({ a: 1 }, { b: 1 }), 2);
});

test('le serveur de développement ne sert que le dossier des boucles', () => {
  const root = systemPath('/r/baked'); // chemins du système : sous Windows, lecteur et « \\ »
  assert.equal(servePath(root, '/baked/tree/loop.mp4'), join(root, 'tree/loop.mp4'));
  assert.equal(servePath(root, '/baked/index.json?v=1'), join(root, 'index.json'));
  for (const bad of ['/baked/../package.json', '/baked/%2e%2e/x', '/baked/.frames-tree/frame-0000.png', '/baked/a b']) assert.equal(servePath(root, bad), null, bad);
});

test('une boucle rendue dans l’application est périmée quand le moteur ou la scène change', () => {
  const scene = { id: 'a', elements: [] };
  const manifest = { codeHash: 'aaaa', sceneHash: sceneStamp(scene) };
  assert.equal(localLoopFresh(manifest, { codeHash: 'aaaa', scene }), true);
  assert.equal(localLoopFresh(manifest, { codeHash: 'bbbb', scene }), false);
  assert.equal(localLoopFresh(manifest, { codeHash: 'aaaa', scene: { ...scene, camera: {} } }), false);
  assert.equal(localLoopFresh({ codeHash: null }, { codeHash: 'aaaa', scene }), false);
  assert.equal(localLoopFresh(manifest, { codeHash: null, scene }), true);
});
