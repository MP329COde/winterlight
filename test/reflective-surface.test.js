import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ELEMENT_TYPES } from '../src/scene-data.js';
import { buildIceLake } from '../src/props-lake.js';
import { createReflectiveSurface } from '../src/reflective-surface.js';

const mirrorOf = object => { let found; object.traverse(child => { if (child.isReflector) found = child; }); return found; };
const compile = material => {
  const shader = { uniforms: {}, ...THREE.ShaderLib.physical };
  shader.uniforms = {}; material.onBeforeCompile(shader); return shader;
};

test('icelake : anciennes données (quatre paramètres) toujours valides, glace par défaut', () => {
  const lake = buildIceLake({ params: { width: 40, depth: 20, color: '#24344c', reflection: .75 } });
  const mirror = mirrorOf(lake.object);
  assert.equal(mirror.userData.wlSurface, 'ice');
  const box = new THREE.Box3().setFromObject(lake.object).getSize(new THREE.Vector3());
  assert.ok(Math.abs(box.x - 40) < 1e-3 && Math.abs(box.z - 20) < 1e-3 && box.y < 1e-3);
  lake.dispose();
});

test('icelake : chaque variante injecte tout son code et suit le temps', () => {
  const { defaults, params } = ELEMENT_TYPES.icelake;
  for (const surface of params.surface.values) for (const shape of params.shape.values) {
    const lake = buildIceLake({ params: { ...defaults, surface, shape } });
    const { material } = mirrorOf(lake.object), shader = compile(material);
    for (const part of ['wlMirrorAt', 'wlShore', 'float wlCover', 'float wlRough', 'vec2 wlSlope', 'radiance *= wlCover', 'outgoingLight = mix']) {
      assert.ok(shader.fragmentShader.includes(part), `${surface}/${shape} : ${part}`);
    }
    assert.ok(shader.vertexShader.includes('vWlMirror = textureMatrix'));
    lake.animate(12.5);
    assert.equal(shader.uniforms.wlTime.value, 12.5);
    lake.dispose();
  }
});

test('surface réfléchissante : transparents visibles dans le reflet, pas de miroirs en cascade', () => {
  const a = createReflectiveSurface(new THREE.PlaneGeometry(1, 1), { resolution: 16 });
  const b = createReflectiveSurface(new THREE.PlaneGeometry(1, 1), { resolution: 16 });
  const scene = new THREE.Scene().add(a.mesh, b.mesh), camera = new THREE.PerspectiveCamera();
  camera.position.z = 3; scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
  let renders = 0, revealed = 0;
  scene.userData.revealDeferred = run => { revealed++; run(); };
  const renderer = { xr: {}, shadowMap: {}, state: { buffers: { depth: { setMask() {} } } }, getRenderTarget: () => null, setRenderTarget() {},
    render(s, c) { renders++; b.mesh.onBeforeRender(renderer, s, c); } };
  a.mesh.onBeforeRender(renderer, scene, camera);
  assert.deepEqual([renders, revealed, a.mesh.visible], [1, 1, true]);
  // Vue immobile : une image sur deux ; caméra déplacée : tout de suite.
  a.mesh.onBeforeRender(renderer, scene, camera); assert.equal(renders, 1);
  a.mesh.onBeforeRender(renderer, scene, camera); assert.equal(renders, 2);
  camera.position.x = 1; camera.updateMatrixWorld(true);
  a.mesh.onBeforeRender(renderer, scene, camera); assert.equal(renders, 3);
  a.dispose(); b.dispose();
});
