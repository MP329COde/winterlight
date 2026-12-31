import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ELEMENT_TYPES } from '../src/scene-data.js';
import { cleanParams } from '../src/creator-logic.js';
import { createRiver, waterProfile } from '../src/river-flow.js';
import { buildRiver, floatAt, rockSpots, waterGeometry } from '../src/props-river.js';
import { createReflectiveSurface } from '../src/reflective-surface.js';

const calm = { rocks: 0, curve: 0, speed: 1 };

test('rivière : plus rapide au milieu qu’au bord, longueur respectée', () => {
  const river = createRiver(calm), s = river.length / 2;
  assert.ok(Math.abs(river.length - 14) < .2);
  assert.ok(river.flow(s, 0).u > river.flow(s, river.half(s) * .95).u * 1.8);
});

test('rivière : le courant contourne un rocher émergé et laisse un sillage', () => {
  const river = createRiver(calm);
  river.rocks.push({ s: 7, t: 0, r: .3, submerged: false, seed: 0 });
  const free = river.flow(3, 0).u;
  assert.ok(river.flow(6.65, 0).u < free * .5, 'l’eau ralentit devant');
  assert.ok(river.flow(7, .34).u > free * 1.1, 'elle accélère sur les côtés');
  assert.ok(river.flow(7.8, 0).u < free * .7, 'calme derrière');
  assert.ok(river.flow(6.65, 0).foam > .5, 'bourrelet d’écume en amont');
  assert.ok(Math.abs(river.around(7, .02)) >= .3, 'ce qui dérive est écarté');
});

test('rivière : une pierre noyée bombe la nappe et réduit la profondeur', () => {
  const river = createRiver(calm);
  river.rocks.push({ s: 7, t: 0, r: .4, submerged: true, seed: 0 });
  assert.ok(river.flow(7, 0).y > river.flow(3, 0).y + .05);
  assert.ok(river.flow(7, 0).depth < .2);
  assert.ok(river.flow(7, 0).stone > .9);
});

test('cascade : amont surélevé, chute continue, écume au pied, falaise sous la lèvre', () => {
  const river = createRiver({ ...calm, drop: 1.2, rocks: 6 });
  assert.ok(river.level(1) > 1.2);
  assert.ok(river.level(river.length - 1) < .1);
  for (let s = 0, last = Infinity; s < river.length; s += .05) { const y = river.level(s); assert.ok(y <= last + 1e-9, `remonte à ${s}`); last = y; }
  assert.ok(river.flow(river.lip + river.run + .2, 0).foam > .7);
  assert.ok(river.flow(river.lip + river.run / 2, 0).fall > .9);
  assert.ok(rockSpots(river).some(spot => spot.y > .8 && spot.y < 1.1));
});

test('rivière : mêmes paramètres, même cours ; tracé à la main suivi', () => {
  assert.deepEqual(createRiver({ seed: 12 }).rocks, createRiver({ seed: 12 }).rocks);
  const river = createRiver({ points: [[0, 0, 0], [0, 0, -6]] });
  assert.ok(Math.abs(river.length - 6) < .2);
  assert.ok(Math.abs(river.place(3, 0).x) < 1e-6 && Math.abs(river.place(3, 0).z + 3) < .1);
});

test('rivière : maillage fini, faces vers le haut, dérive bornée au cours', () => {
  const river = createRiver({ drop: 1 }), geometry = waterGeometry(river);
  for (const attribute of Object.values(geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
  const normal = geometry.attributes.normal;
  let down = 0;
  for (let i = 0; i < normal.count; i++) if (normal.getZ(i) < 0) down++;
  assert.equal(down, 0);
  for (let i = 0; i < 40; i++) for (const time of [0, 9.5, 133]) {
    const at = floatAt(river, i, time);
    assert.ok([at.x, at.y, at.z, at.size].every(Number.isFinite) && at.size >= 0);
  }
});

test('rivière : valeurs par défaut valides, élément construit, animé et libéré', () => {
  const { defaults } = ELEMENT_TYPES.river;
  assert.deepEqual(cleanParams('river', defaults), defaults);
  for (const params of [defaults, { ...defaults, drop: 1.4, speed: 2, floats: 1 }, { ...defaults, banks: false, rocks: 0, speed: 0 }]) {
    const built = buildRiver({ id: 'r', params });
    built.animate(4.2);
    assert.ok(built.object.getObjectByName('river-water').isReflector);
    built.dispose();
  }
});

test('surface courante : le shader reçoit le courant et garde le miroir à plat', () => {
  const water = createReflectiveSurface(new THREE.PlaneGeometry(1, 1), { kind: 'river', resolution: 16 });
  const shader = { ...THREE.ShaderLib.physical, uniforms: {} };
  water.mesh.material.onBeforeCompile(shader);
  for (const part of ['attribute vec4 wlInfo', 'vec4(position.xy, 0., 1.)']) assert.ok(shader.vertexShader.includes(part), part);
  for (const part of ['wlRapids', 'wlFroth', 'wlPebbles', 'wlCrust', 'wlStreak']) assert.ok(shader.fragmentShader.includes(part), part);
  water.dispose();
});

test('terrain sculpté : l’eau ne remonte jamais, remplit les creux et blanchit dans la pente', () => {
  assert.deepEqual(waterProfile([0, 0, 0]), [0, 0, 0]);
  const hill = Array.from({ length: 29 }, (_, i) => i < 10 ? 1.5 : i < 14 ? 1.5 - (i - 9) * .3 : i < 20 ? -.2 : 0);
  const profile = waterProfile(hill);
  for (let i = 1; i < profile.length; i++) assert.ok(profile[i] <= profile[i - 1] + 1e-9);
  assert.ok(profile.every((y, i) => y >= hill[i] - 1e-9), 'jamais sous le sol');
  assert.equal(profile[16], 0, 'le creux se remplit jusqu’au seuil');
  const river = createRiver(calm, { center: hill, left: hill, right: hill });
  assert.ok(river.level(1) > 1.5 && river.level(river.length - 1) < .1);
  const steep = river.length * 11.5 / 28;
  assert.ok(river.flow(steep, 0).fall > .3 && river.flow(steep, 0).foam > .3);
});

test('terrain sculpté : la rivière se refait à la pose, et seulement si le relief change', () => {
  const built = buildRiver({ id: 'r', params: ELEMENT_TYPES.river.defaults });
  const holder = new THREE.Group().add(built.object);
  const water = () => built.object.getObjectByName('river-water');
  const flatWater = water();
  built.place(holder, () => 0);
  assert.equal(water(), flatWater);
  const hill = x => x < 0 ? 1 : 0;
  built.place(holder, x => hill(x));
  const raised = water();
  assert.notEqual(raised, flatWater);
  assert.ok(new THREE.Box3().setFromObject(raised).max.y > 1);
  built.place(holder, x => hill(x));
  assert.equal(water(), raised);
  assert.equal(built.object.children.filter(child => child.name === 'river-water').length, 1);
  built.dispose();
});
