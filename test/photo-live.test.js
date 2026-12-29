import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PhotoLive, addDirection, emptyHarmonics, fillHarmonics, garlandShares } from '../src/photo-live.js';
import { liveSettings, photoSettings } from '../src/photo-light.js';
import { defaults, photoLiveEnabled, profiles } from '../src/settings.js';

const irradiance = (harmonics, normal) => {
  const sh = new THREE.SphericalHarmonics3(); sh.coefficients.forEach((c, i) => c.copy(harmonics[i]));
  return sh.getIrradianceAt(normal, new THREE.Vector3());
};

function room() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 16 / 9, .1, 100);
  camera.position.set(0, 2, 7); camera.lookAt(0, 1, 0); camera.updateMatrixWorld();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x884422 })); floor.name = 'floor';
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(12, 6).translate(0, 3, -3), new THREE.MeshStandardMaterial({ color: 0xccaa88 })); wall.name = 'wall-back';
  const lamp = new THREE.PointLight(0xffb070, 9, 12, 2); lamp.name = 'floor-lamp-light'; lamp.position.set(3, 1.6, -2); lamp.castShadow = true; lamp.shadow.radius = 4;
  const shade = new THREE.Object3D(); shade.name = 'floor-lamp-shade'; shade.position.set(3, 1.6, -2);
  const sky = new THREE.HemisphereLight(0xffffff, 0, .3);
  const bounce = new THREE.PointLight(0xffa066, 2); bounce.name = 'cabin-bounce';
  const tree = new THREE.Group(); tree.name = 'tree-lights'; const glow = new THREE.PointLight(0xffb46b, 2.2, 7, 2); glow.position.y = 1; tree.add(glow);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.01, 3, 2), new THREE.MeshBasicMaterial(), 100); bulbs.name = 'tree-led-glass';
  for (let i = 0; i < 100; i++) bulbs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, i / 50, 0));
  tree.add(bulbs); scene.add(floor, wall, lamp, shade, sky, bounce, tree);
  return { scene, camera, sceneKind: 'tree', settings: { shadows: true }, lamp, sky, bounce, glow };
}
const picture = scene => { const out = []; scene.traverse(o => out.push([o.uuid, o.visible, o.intensity, o.shadow?.radius, o.color?.getHex()])); return JSON.stringify(out); };

test('une direction rangée dans la sonde éclaire comme une source directionnelle', () => {
  const sh = emptyHarmonics(), up = new THREE.Vector3(0, 1, 0);
  addDirection(sh, up, 1, 1, 1);
  assert.ok(Math.abs(irradiance(sh, up).x - 1) < .1);
  assert.ok(Math.abs(irradiance(sh, new THREE.Vector3(0, -1, 0)).x) < .1);
});

test('le remplissage vient de la caméra et du haut, avec l’intensité demandée', () => {
  const sh = fillHarmonics(1);
  assert.ok(irradiance(sh, new THREE.Vector3(0, 0, 1)).x > .5);
  assert.ok(irradiance(sh, new THREE.Vector3(0, 0, -1)).x < .1);
  assert.ok(Math.abs(irradiance(fillHarmonics(.5), new THREE.Vector3(0, 1, 0)).x * 2 - irradiance(sh, new THREE.Vector3(0, 1, 0)).x) < 1e-6);
});

test('chaque ampoule va à la lumière la plus proche', () => {
  const at = y => new THREE.Vector3(0, y, 0);
  assert.deepEqual(garlandShares([at(0), at(.1), at(5), at(6)], [at(0), at(5)]), [.5, .5]);
  assert.deepEqual(garlandShares([at(0)], []), []);
});

test('la lumière est posée pour une image puis retirée sans laisser de trace', () => {
  const engine = room(), live = new PhotoLive(), before = picture(engine.scene);
  for (let frame = 0; frame < 3; frame++) {
    live.before(engine); live.before(engine);
    assert.equal(engine.scene.getObjectsByProperty('name', 'photo-live').length, 1);
    assert.equal(live.cones.length, 2);
    assert.ok(Math.abs(engine.lamp.intensity - 6.3) < 1e-9 && engine.bounce.intensity === 0 && engine.glow.intensity > 2.2 * .75);
    live.after(); live.after();
    assert.equal(picture(engine.scene), before);
  }
  live.dispose();
  assert.equal(picture(engine.scene), before);
  assert.equal(live.cones.length, 0);
});

test('le nombre de lumières ne change pas quand une source varie ou s’éteint', () => {
  const engine = room(), live = new PhotoLive();
  const count = () => { let n = 0; engine.scene.traverseVisible(o => { if (o.isLight) n++; }); return n; };
  live.before(engine); const full = count(), lit = live.probe.sh.coefficients[0].x; live.after();
  engine.lamp.intensity = 0; live.before(engine);
  assert.equal(count(), full); assert.ok(live.probe.sh.coefficients[0].x < lit); assert.equal(live.cones[0].cone.intensity, 0);
  live.after(); assert.equal(engine.lamp.intensity, 0);
});

test('la capture des reflets voit les mêmes lumières, éteintes', () => {
  const engine = { ...room(), photoLight: () => true }, live = new PhotoLive(), { scene } = engine;
  let pets = 0; scene.onBeforeRender = () => { pets++; };
  live.before(engine); live.after();
  scene.onBeforeRender();
  assert.equal(live.group.parent, scene);
  assert.ok(live.cones.every(({ cone }) => cone.intensity === 0) && live.probe.sh.coefficients.every(c => c.lengthSq() === 0));
  assert.equal(engine.lamp.intensity, 9);
  scene.onAfterRender();
  assert.equal(live.group.parent, null);
  assert.equal(pets, 1); // le crochet d'origine est conservé
  live.invalidate(); live.before(engine); scene.onBeforeRender(); live.after(); assert.equal(pets, 2);
  engine.photoLight = () => false; scene.onBeforeRender(); assert.equal(live.group.parent, null);
});

test('active en qualité haute et moyenne, coupée dans les profils légers', () => {
  const on = name => photoLiveEnabled({ ...defaults, ...profiles[name], profile: name });
  for (const name of ['balanced', 'high', 'ultra']) assert.ok(on(name), name);
  for (const name of ['minimal', 'economy', 'tv']) assert.ok(!on(name), name);
});

test('le temps réel partage l’étalonnage de la photo', () => {
  const photo = photoSettings(defaults, 'cabin'), live = liveSettings(defaults, 'cabin');
  for (const key of ['exposure', 'contrast', 'saturation', 'bloomStrength']) assert.equal(live[key], photo[key]);
  assert.ok(Math.abs(live.vignette - photo.vignette) < 1e-9);
  assert.equal(live.dof, defaults.dof); assert.ok(live.lens < 1);
});
