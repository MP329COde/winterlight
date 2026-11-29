import test from 'node:test';
import assert from 'node:assert/strict';
import { BAKE_PRESETS, accumulate, aspectMatches, bakeKey, bakeSize, createManifest, jitterOffsets, loopBlend,
  photographicSettings, rawFrameCount, resolve, shutterTimes, validManifest } from '../src/photo-bake.js';
import { defaults, validateSettings } from '../src/settings.js';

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

test('le manifeste décrit une boucle complète et contrôle sa proportion', () => {
  const manifest = createManifest({ key: 'tree-standard-0', scene: 'tree', preset: 'standard', width: 1920, height: 1080, frames: 3, type: 'image/webp', settings: {} });
  assert.ok(validManifest(manifest));
  assert.deepEqual(manifest.files, ['frame-0000.webp', 'frame-0001.webp', 'frame-0002.webp']);
  assert.equal(manifest.camera, 'fixed');
  assert.equal(createManifest({ ...manifest, preset: 'draft', type: 'image/jpeg' }).files[0], 'frame-0000.jpg');
  assert.ok(!validManifest({ ...manifest, files: [] }));
  assert.ok(!validManifest({ ...manifest, format: 99 }));
  assert.ok(aspectMatches(manifest, 2560, 1440));
  assert.ok(aspectMatches(manifest, 1920, 1100));
  assert.ok(!aspectMatches(manifest, 1080, 1920));
});
