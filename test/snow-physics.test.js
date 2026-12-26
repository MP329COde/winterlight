import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SNOW_CLOCK, createSnowBuffers, rebaseSnow, snowClock, snowDomain, snowPosition, snowSway, snowTurbulence } from '../src/snow.js';
import { sheltersSnow } from '../src/snow-shelter.js';
import { createSnowMaterial } from '../src/snow-material.js';
import { addSnowCover, enhanceMaterial, snowSparkleUniforms } from '../src/materials.js';
import { addSnowSurfaceDetail } from '../src/snow-ground.js';
import { photoMaterial } from '../src/pbr-assets.js';

const { ShaderLib } = THREE;
function compile(material) {
  const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  material.onBeforeCompile(shader, null);
  return shader;
}
const count = (text, part) => text.split(part).length - 1;

test('scènes à base vide : la neige tombe dans le volume où ses flocons sont créés, des deux côtés', () => {
  assert.deepEqual(snowDomain('empty'), snowDomain('forest'));
  const { minX, maxX } = snowDomain('empty');
  const buffers = createSnowBuffers(400, undefined, undefined, 'forest');
  const xs = Array.from({ length: 400 }, (_, i) => snowPosition(buffers, i, 'empty', { fall: 3, drift: 0, time: 9 }).x);
  assert.ok(xs.filter(x => x > 1).length > 100 && xs.filter(x => x < -1).length > 100);
  assert.ok(Math.min(...xs) >= minX && Math.max(...xs) <= maxX);
});

test('remise à zéro des accumulateurs : aucun flocon ne bouge', () => {
  const buffers = createSnowBuffers(300, undefined, undefined, 'forest'), state = { fall: 517.3, drift: -83.7, time: 640 };
  const at = () => Array.from({ length: 300 }, (_, i) => snowPosition(buffers, i, 'forest', state));
  const before = at();
  rebaseSnow(buffers, 'forest', state);
  assert.equal(state.fall, 0); assert.equal(state.drift, 0);
  const { minX, maxX, top, bottom } = snowDomain('forest');
  // Écart modulo la taille du volume (un flocon exactement sur la limite peut changer de bord).
  const gap = (a, b, period) => { const d = Math.abs(a - b) % period; return Math.min(d, period - d); };
  at().forEach((p, i) => {
    assert.ok(gap(p.y, before[i].y, top - bottom) < 1e-4, `hauteur du flocon ${i}`);
    assert.ok(gap(p.x, before[i].x, maxX - minX) < 1e-3, `abscisse du flocon ${i}`);
  });
});

test('horloge des flocons : son repli toutes les heures est invisible', () => {
  assert.equal(snowClock(12.5), 12.5);
  assert.ok(snowClock(9 * SNOW_CLOCK + 4) >= SNOW_CLOCK);
  const before = snowClock(2 * SNOW_CLOCK - 1e-6), after = snowClock(2 * SNOW_CLOCK + 1e-6);
  assert.ok(before - after > SNOW_CLOCK - 1, 'l’horloge se replie bien ici');
  for (const phase of [0, .7, 2.9, 6.1]) {
    const a = [...snowSway(before, phase), ...snowTurbulence(before, 2, -3, phase)], b = [...snowSway(after, phase), ...snowTurbulence(after, 2, -3, phase)];
    a.forEach((value, i) => assert.ok(Math.abs(value - b[i]) < 1e-4, `saut de ${Math.abs(value - b[i])} m`));
  }
});

test('toits : murs et tuiles abritent de la neige, vitres et particules non', () => {
  const geometry = new THREE.BoxGeometry();
  assert.equal(sheltersSnow(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial())), true);
  assert.equal(sheltersSnow(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ transparent: true, opacity: .2 }))), false);
  assert.equal(sheltersSnow(new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ transmission: .9 }))), false);
  assert.equal(sheltersSnow(new THREE.Points(geometry, new THREE.PointsMaterial())), false);
  const { uniforms } = createSnowMaterial();
  assert.equal(uniforms.useRoofs.value, 0);
});

test('optique de la neige : évaluée par lumière, injectée une seule fois, quel que soit l’ordre des crochets', () => {
  const make = () => new THREE.MeshStandardMaterial();
  const ground = compile(addSnowSurfaceDetail(enhanceMaterial(make(), { glints: 1 }), { tracks: true }));
  const roof = compile(addSnowCover(enhanceMaterial(make(), { glints: .8, grain: true })));
  for (const { fragmentShader, uniforms } of [ground, roof]) {
    assert.equal(count(fragmentShader, '#define RE_Direct RE_Direct_Snow'), 1);
    assert.equal(count(fragmentShader, 'soPrepare(normal,'), 1);
    assert.equal(count(fragmentShader.replace(/uniform float snowCover, glintAmount, snowCoverage;/, 'uniform float snowCoverage;'), 'uniform float snowCoverage;'), 1, 'uniform déclaré deux fois');
    assert.equal(uniforms.snowTime, snowSparkleUniforms.snowTime);
  }
  assert.ok(photoMaterial(null, 'snow').userData.enhanced, 'la neige des objets a la même optique que le sol');
  assert.equal(photoMaterial(null, 'brick').userData.enhanced, undefined);
});

test('sol fixe (rise: false) : aspect de la neige sans soulèvement ni signalement aux éléments', () => {
  const fixed = addSnowSurfaceDetail(enhanceMaterial(new THREE.MeshStandardMaterial(), { glints: 1 }), { rise: false });
  assert.equal(fixed.userData.snowSurface, undefined);
  assert.ok(!compile(fixed).vertexShader.includes('snowThickness - 1.'));
  const moving = addSnowSurfaceDetail(enhanceMaterial(new THREE.MeshStandardMaterial(), { glints: 1 }));
  assert.ok(moving.userData.snowSurface);
  assert.ok(compile(moving).vertexShader.includes('snowThickness - 1.'));
  assert.notEqual(fixed.customProgramCacheKey(), moving.customProgramCacheKey());
});
