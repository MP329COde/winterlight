import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { EFFECT_DEFAULTS, EFFECT_KEYS, EFFECT_RANGES, GRADE_KEYS, effectUniforms, setEffects } from '../src/render-effects.js';
import { SCENES, defaults, looks, profiles, validateSettings } from '../src/settings.js';
import { bakeKey } from '../src/photo-bake.js';
import '../src/shadow-filter.js';
import '../src/specular-filter.js';
import { airLights } from '../src/volumetric-light.js';
import { FloorReflection } from '../src/floor-reflection.js';
import { SUBSURFACE, subsurface } from '../src/subsurface.js';
import { createAirDust, setAirDust } from '../src/air-dust.js';
import { bow } from '../src/outdoor-kit.js';
import { applyPhotoLook } from '../src/photo-look.js';

const shaderOf = material => {
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  material.onBeforeCompile(shader, null);
  return shader;
};

test('réglages : valeurs par défaut dans les bornes, valeurs folles ramenées', () => {
  for (const key of EFFECT_KEYS) {
    const [low, high] = EFFECT_RANGES[key];
    assert.equal(defaults[key], EFFECT_DEFAULTS[key]);
    assert.ok(defaults[key] >= low && defaults[key] <= high, key);
    for (const wild of [99, -99, NaN, 'x', null]) { const v = validateSettings({ ...defaults, [key]: wild })[key]; assert.ok(v >= low && v <= high, `${key} ${wild}`); }
  }
  for (const look of Object.values(looks)) for (const key of GRADE_KEYS) assert.ok(Math.abs(look[key]) <= 1);
});

test('boucles : la clé ne change que si un effet quitte sa valeur par défaut', () => {
  for (const scene of SCENES.filter(s => s !== 'photo').slice(0, 4)) {
    const settings = validateSettings({ ...defaults, ...profiles.high, scene }), old = { ...settings };
    for (const key of EFFECT_KEYS) delete old[key];
    assert.equal(bakeKey(settings), bakeKey(old), scene);
    for (const key of EFFECT_KEYS) assert.notEqual(bakeKey({ ...settings, [key]: EFFECT_RANGES[key][1] }), bakeKey(settings), key);
  }
});

test('interface : chaque effet a son curseur, aux mêmes bornes, et un texte traduit', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const english = JSON.parse(readFileSync(new URL('../src/locales/en.json', import.meta.url)));
  for (const key of EFFECT_KEYS) {
    const row = app.match(new RegExp(`<label class="field">([^<]+) <output id="${key}-value"></output><input id="${key}" type="range" min="([^"]+)" max="([^"]+)"`));
    assert.ok(row, key);
    assert.deepEqual([Number(row[2]), Number(row[3])], EFFECT_RANGES[key], key);
    assert.ok(english[row[1]], row[1]);
  }
});

test('rugosité et ombres : les shaders de three reçoivent bien les nouveaux calculs', () => {
  assert.match(THREE.ShaderChunk.lights_physical_fragment, /dFdx\s*\(\s*normal|fwidth\s*\(\s*normal/);
  const shadows = THREE.ShaderChunk.shadowmap_pars_fragment;
  for (const name of ['wlPlaneShadow', 'getSpotShadow', 'wlSearch', 'wlTaps']) assert.ok(shadows.includes(name), name);
});

test('diffusion sous la surface : ajoutée à la lumière directe, crochet et clé d’origine conservés', () => {
  setEffects({ surfaceDetail: 1, subsurface: 1.5 });
  for (const kind of Object.keys(SUBSURFACE)) {
    const material = new THREE.MeshPhysicalMaterial();
    material.onBeforeCompile = shader => { shader.fragmentShader += '// avant'; };
    const before = new THREE.MeshPhysicalMaterial().customProgramCacheKey();
    subsurface(material, kind);
    const shader = shaderOf(material);
    assert.ok(shader.fragmentShader.includes('#define RE_Direct RE_Direct_Subsurface') && shader.fragmentShader.endsWith('// avant'), kind);
    assert.equal(shader.uniforms.wlSubsurface, effectUniforms.wlSubsurface);
    assert.equal(shader.uniforms.wlSubsurface.value, 1.5);
    assert.notEqual(material.customProgramCacheKey(), before);
  }
  setEffects(defaults);
});

test('lumière volumétrique : les sources les plus fortes, celles qui éclairent', () => {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(0xffffff, 1), fill = new THREE.DirectionalLight(0xffffff, 9);
  sun.castShadow = true; scene.add(sun, fill);
  for (let i = 0; i < 9; i++) scene.add(new THREE.PointLight(0xffffff, i));
  scene.add(new THREE.SpotLight(0xffffff, 2));
  const lights = airLights(scene);
  assert.equal(lights.sun, sun, 'un appoint sans ombre ne fait pas de faisceau');
  assert.deepEqual(lights.points.map(l => l.intensity), [8, 7, 6, 5, 4, 3]);
  assert.equal(lights.spots.length, 1);
});

test('reflet du sol : seulement sur un sol plan, libéré avec la scène', () => {
  const reflection = new FloorReflection(), scene = new THREE.Scene();
  assert.equal(reflection.attach(scene), false);
  reflection.set(1); assert.equal(reflection.mirror, null, 'sans sol, aucun rendu de plus');
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial()); floor.name = 'floor'; scene.add(floor);
  assert.equal(reflection.attach(scene), true);
  assert.ok(shaderOf(floor.material).fragmentShader.includes('radiance = mix(radiance, frSum, frAmount)'));
  reflection.set(.3, 'low'); assert.equal(reflection.mirror.getRenderTarget().width, 512);
  reflection.set(0); assert.equal(reflection.mirror, null);
  reflection.detach(); assert.equal(reflection.floor, null);
});

test('poussière : graines fixes, quantité réglable, coupée à zéro', () => {
  const make = () => createAirDust({ value: 0 }, [-1, 0, -1], [1, 2, 1], 50), scene = new THREE.Scene(), dust = make();
  assert.deepEqual(dust.geometry.attributes.seed.array, make().geometry.attributes.seed.array);
  assert.ok(dust.geometry.attributes.seed.array.every(v => v >= 0 && v < 1));
  scene.add(dust);
  setAirDust(scene, 0, 5); assert.equal(dust.visible, false);
  setAirDust(scene, 2, 5); assert.equal(dust.visible, true); assert.equal(dust.material.uniforms.amount.value, 2);
  assert.doesNotThrow(() => setAirDust(new THREE.Scene(), 1, 5));
});

test('copie d’un mur déjà traité : le crochet n’est pas posé deux fois', () => {
  const scene = new THREE.Scene(), wall = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshStandardMaterial());
  wall.name = 'wall-back'; scene.add(wall); applyPhotoLook(scene, 'fireplace');
  const copy = wall.clone(); copy.material = wall.material.clone();
  copy.material.onBeforeCompile = wall.material.onBeforeCompile; copy.material.customProgramCacheKey = wall.material.customProgramCacheKey;
  scene.add(copy); applyPhotoLook(scene, 'fireplace');
  assert.equal(shaderOf(copy.material).vertexShader.split('varying vec3 plWorld;').length, 2);
});

test('nœuds de ruban : une normale par sommet', () => {
  const group = new THREE.Group(); bow(group, new THREE.MeshBasicMaterial(), .1);
  group.traverse(o => { if (o.isMesh) assert.equal(o.geometry.attributes.normal.count, o.geometry.attributes.position.count); });
});
