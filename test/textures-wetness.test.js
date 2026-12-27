import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { generators } from '../src/textures.js';
import { setWetness } from '../src/wetness.js';
import { TEXTURES, TEXTURE_LABELS } from '../src/scene-data.js';
import { sanitizeSceneCustom } from '../src/scene-custom.js';

test('chaque matière proposée a un libellé et un générateur', () => {
  for (const name of TEXTURES.filter(name => name !== 'none')) {
    assert.ok(TEXTURE_LABELS[name], name);
    assert.equal(typeof generators[name], 'function', name);
  }
});

test('nouvelles matières : grises (teintables), avec du relief et répétables', () => {
  for (const name of ['knit', 'curlywool', 'felt', 'plaid', 'velour', 'leather', 'veinedstone', 'frost']) {
    const { albedo, normal } = generators[name](64, {});
    for (let i = 0; i < albedo.length; i += 4) assert.ok(albedo[i] === albedo[i + 1] && albedo[i] === albedo[i + 2], name);
    assert.ok(new Set(albedo).size > 8, `${name} : motif uni`);
    assert.ok(new Set(normal).size > 4, `${name} : sans relief`);
  }
});

test('pluie : surfaces plus sombres et lisses, puis exactement restaurées', () => {
  const scene = new THREE.Scene(), solid = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: .8 });
  const glass = new THREE.MeshStandardMaterial({ transparent: true, roughness: .1 });
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), solid), new THREE.Mesh(new THREE.BoxGeometry(), glass));
  const color = solid.color.getHex();
  setWetness(scene, 1); setWetness(scene, 1);
  assert.ok(Math.abs(solid.roughness - .32) < 1e-9);
  assert.ok(solid.color.r < new THREE.Color(color).r);
  assert.equal(glass.roughness, .1);
  setWetness(scene, 0);
  assert.equal(solid.roughness, .8);
  assert.equal(solid.color.getHex(), color);
});

test('décor : la matière choisie est gardée, une matière inconnue ignorée', () => {
  const clean = sanitizeSceneCustom({ tree: { objects: { sofa: { texture: 'knit', repeat: 99 }, rug: { texture: 'lave' } } } });
  assert.deepEqual(clean.tree.objects, { sofa: { texture: 'knit', repeat: 40 } });
});
