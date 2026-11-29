import test from 'node:test';
import assert from 'node:assert/strict';
import { lightLevel, firePulse } from '../src/lighting.js';
import { snowSurfaceHeight, snowHeightField, snowPosition } from '../src/snow.js';

test('les variations du feu sont bornées, continues et reproductibles après une pause', () => {
  for (let i = 0; i < 1000; i++) {
    const time = i * .01;
    const pulse = firePulse(time);
    assert.ok(pulse > .9 && pulse < 1.1);
    assert.ok(Math.abs(pulse - firePulse(time + .001)) < .002);
    assert.equal(pulse, firePulse(time));
  }
});

test('les guirlandes fixes ne scintillent pas ; les autres modes restent continus et lumineux', () => {
  for (const mode of ['steady', 'twinkle', 'breathe', 'chase']) {
    for (let i = 0; i < 300; i++) {
      const time = i * .03;
      const level = lightLevel(time, mode, i % 16);
      assert.ok(level >= .29 && level <= 1.001);
      assert.ok(Math.abs(level - lightLevel(time + .001, mode, i % 16)) < .003);
      if (mode === 'steady') assert.equal(level, 1);
    }
  }
});

test('les flocons ne tombent pas sous les toitures, même après un changement de composition', () => {
  const roof = { type: 'roof', x: 0, z: -5, y: 0, eaves: 5, rise: 2, halfWidth: 6, halfDepth: 5 };
  assert.equal(snowSurfaceHeight(0, -5, [roof]), 7);
  assert.equal(snowSurfaceHeight(6, -5, [roof]), 5);
  assert.ok(snowSurfaceHeight(7, -5, [roof]) < .2);
  // Sous la toiture, un flocon est masqué (posé sur le toit) jusqu'à ce qu'il reparte en haut.
  const field = snowHeightField('night', [roof]);
  assert.ok(field.floorAt(0, -5) >= 6.9);
  const buffers = { positions: new Float32Array([0, 2, -5]), speeds: new Float32Array([.3]), phases: new Float32Array([0]) };
  assert.equal(snowPosition(buffers, 0, 'night', { fall: 0, drift: 0, time: 0 }, field.floorAt).visible, false);
  buffers.positions[1] = 7.3;
  assert.equal(snowPosition(buffers, 0, 'night', { fall: 0, drift: 0, time: 0 }, field.floorAt).visible, true);
  const rotated = { ...roof, halfWidth: 2, halfDepth: 1, rotation: Math.PI / 2 };
  assert.ok(snowSurfaceHeight(0, -3.5, [rotated]) > 5);
  assert.ok(snowSurfaceHeight(1.5, -5, [rotated]) < .2);
});
