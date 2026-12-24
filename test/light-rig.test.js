import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { LIGHT_GROUPS, LIGHT_MOTIONS, LIGHT_SCENES, LAMP_LIMIT, applyLightScene, isNeutralRig, lampsOf, matchingScene, motionLevel, rainbowHex, sanitizeLightRig, tinted, warmthTint, withGroup, withLamps } from '../src/light-rig.js';
import { createLightRig, lightGroupOf } from '../src/light-rig-runtime.js';
import { defaults, validateSettings } from '../src/settings.js';
import { visualSettings } from '../src/photo-bake.js';

test('éclairage : une entrée invalide ou par défaut donne un rig vide', () => {
  for (const input of [null, 3, [], 'x', { groups: 4 }, { groups: { sky: { power: 1, warmth: 0 } } }, { halo: 'a', lamps: { tree: [{ at: [1, 2] }] } }]) assert.deepEqual(sanitizeLightRig(input), {});
  assert.ok(isNeutralRig(undefined));
  assert.deepEqual(sanitizeLightRig({ groups: { sky: { power: 99, color: 'rouge', motion: 'zzz' } } }), { groups: { sky: { power: 3 } } });
});
test('éclairage : la clé de précalcul ne change que si l’éclairage change', () => {
  assert.ok(!('lightRig' in visualSettings(validateSettings({ ...defaults }))));
  assert.ok('lightRig' in visualSettings(validateSettings({ ...defaults, lightRig: { groups: { sky: { power: .5 } } } })));
});
test('éclairage : chaque ambiance est canonique, reconnue, et garde les lampes posées', () => {
  const mine = withLamps({}, { scene: 'tree' }, [{ at: [0, 1, 0] }]);
  for (const { id, rig } of LIGHT_SCENES) {
    for (const group of Object.keys(rig.groups ?? {})) assert.ok(group in LIGHT_GROUPS, group);
    const applied = applyLightScene(mine, id);
    assert.equal(matchingScene(applied), id);
    assert.equal(lampsOf(applied, { scene: 'tree' }).length, 1);
  }
  assert.equal(matchingScene(withGroup({}, 'sky', { power: .33 })), null);
});
test('éclairage : les lampes sont bornées, par scène et par photo', () => {
  const lamp = { at: [0, 1, 0], power: 50 }, rig = withLamps({}, { scene: 'photo', photoIndex: 2 }, Array(20).fill(lamp));
  assert.equal(lampsOf(rig, { scene: 'photo', photoIndex: 2 }).length, LAMP_LIMIT);
  assert.equal(lampsOf(rig, { scene: 'photo', photoIndex: 3 }).length, 0);
  assert.equal(lampsOf(rig, { scene: 'photo', photoIndex: 2 })[0].power, 4);
});
test('éclairage : la teinte garde la clarté, les animations restent positives', () => {
  const light = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
  for (const w of [-1, -.4, 0, .5, 1]) assert.ok(Math.abs(light(warmthTint(w)) - 1) < 1e-9);
  assert.ok(Math.abs(light(tinted([.8, .5, .2], '#ff8040')) - light([.8, .5, .2])) < 1e-9);
  for (const motion of Object.keys(LIGHT_MOTIONS)) for (let t = 0; t < 60; t += .13) { const v = motionLevel(motion, t, 2); assert.ok(v > .1 && v < 1.4, `${motion} ${v}`); }
  assert.match(rainbowHex(12.3, 4), /^#[0-9a-f]{6}$/);
});

function room() {
  const scene = new THREE.Scene();
  const sky = new THREE.HemisphereLight(0x8899ff, 0x221100, .2), moon = new THREE.DirectionalLight(0xaaccff, 2);
  moon.position.set(3, 6, 2); scene.add(sky, moon, moon.target);
  const holder = new THREE.Group(); holder.userData.elementType = 'house';
  const pane = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ emissive: 0xffaa55, emissiveIntensity: 2 }));
  holder.add(pane); scene.add(holder);
  const fire = new THREE.PointLight(0xff8833, 9); fire.name = 'fire-light'; scene.add(fire);
  return { scene, sky, moon, pane, fire };
}
test('éclairage : le rendu voit les réglages, la scène retrouve ensuite ses valeurs exactes', () => {
  const { scene, sky, moon, pane, fire } = room(), rig = createLightRig();
  rig.attach(scene);
  const state = () => JSON.stringify([sky.intensity, sky.color, moon.intensity, moon.position, moon.shadow.radius, pane.material.emissive, pane.material.emissiveIntensity, fire.intensity, fire.color, scene.environmentIntensity]);
  const origin = state();
  rig.set(sanitizeLightRig({ groups: { sky: { power: 2, warmth: .5 }, moon: { power: .5, color: '#ff0000' }, fire: { power: 0 }, windows: { power: 3, motion: 'rainbow' } }, moonTurn: 90, moonHeight: .5, shadowSoft: 2, halo: .6 }), { scene: 'tree' });
  for (let i = 0; i < 5; i++) {
    rig.before(i);
    assert.equal(sky.intensity, .4); assert.equal(fire.intensity, 0); assert.equal(moon.intensity, 1);
    assert.ok(pane.material.emissiveIntensity > 5); assert.ok(moon.color.b < .01);
    assert.ok(moon.position.y > 6, 'lune plus haute');
    rig.after();
    assert.equal(state(), origin);
  }
  assert.deepEqual(rig.census(), { sky: 1, moon: 1, windows: 1, fire: 1 });
});
test('éclairage : une lampe posée s’ajoute, change les programmes une fois, puis disparaît', () => {
  const { scene } = room(), rig = createLightRig(), settings = { scene: 'tree' };
  rig.attach(scene);
  const one = withLamps({}, settings, [{ at: [1, 2, 0], look: 'star', color: '#00ff00' }]);
  assert.deepEqual(rig.set(one, settings), { shaders: true, shadows: true });
  assert.deepEqual(rig.set(one, settings), { shaders: false, shadows: false });
  assert.ok(scene.getObjectByName('user-lamp-light'));
  rig.set({}, settings);
  assert.equal(scene.getObjectByName('user-lamp-light'), undefined);
});
test('éclairage : la famille d’une source vient de ses ancêtres', () => {
  const light = new THREE.PointLight(), holder = new THREE.Group(); holder.add(light);
  holder.userData.elementType = 'streetlamp'; assert.equal(lightGroupOf(light), 'lamps');
  holder.userData.elementType = 'campfire'; assert.equal(lightGroupOf(light), 'fire');
  holder.userData.elementType = 'candle'; assert.equal(lightGroupOf(light), 'candles');
});
