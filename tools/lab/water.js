// Banc de l'eau (développement uniquement) : une scène rendue par le moteur, à un instant choisi.
//   http://127.0.0.1:<port>/tools/lab/water.html?scene=lac-sous-les-aurores
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Engine } from '../../src/engine.js';
import { defaults, profiles } from '../../src/settings.js';
import { sceneDataFor } from '../../src/scene-registry.js';
import { validateSceneData } from '../../src/scene-data.js';

const view = document.querySelector('#view');
const params = new URLSearchParams(location.search);
const id = params.get('scene') || 'lac-sous-les-aurores';
let override = null;
class WaterEngine extends Engine {
  get editing() { return true; }
  get sceneDataOverride() { return override; }
  get freeCamera() { return true; }
  set freeCamera(value) {}
}

const settings = { ...defaults, ...profiles.balanced, scene: id, renderMode: 'realtime', automatic: false, adaptScale: false,
  adaptFps: false, adaptSnow: false, adaptAo: false, memoryLimit: 0, treeQuality: 'high', textureQuality: 'high' };
const errors = [];
for (const level of ['error', 'warn']) {
  const original = console[level];
  console[level] = (...args) => { errors.push(args.map(String).join(' ').slice(0, 600)); original(...args); };
}

async function start(doc) {
  override = doc ? validateSceneData(doc) : sceneDataFor({ ...settings, scene: id });
  Object.assign(settings, override.settings ?? {});
  const engine = new WaterEngine(view, settings, message => errors.push(String(message)));
  engine.apply(settings);
  engine.setRunning(false);
  await engine.overlay.ready();
  await engine.textures.ready?.();
  engine.apply(settings);
  return engine;
}

let engine;
window.water = {
  errors,
  async load(doc) { engine = await start(doc); window.water.engine = engine; },
  shot({ time = 3, camera, target, fov } = {}) {
    const data = override.camera ?? {};
    engine.camera.position.fromArray(camera ?? data.position ?? [0, 2, 10]);
    engine.camera.fov = fov ?? data.fov ?? 45; engine.camera.updateProjectionMatrix();
    engine.camera.lookAt(new THREE.Vector3().fromArray(target ?? data.target ?? [0, 1, 0]));
    engine.overlay.apply(engine.settings);
    for (let i = 0; i < 3; i++) {
      engine.overlay.animate(time, engine.settings);
      engine.renderer.shadowMap.needsUpdate = true;
      engine.renderFrame();
    }
    return view.toDataURL('image/jpeg', .9);
  }
};
window.water.measure = (frames = 60) => {
  const gl = engine.renderer.getContext(), pixel = new Uint8Array(4);
  const started = performance.now();
  for (let i = 0; i < frames; i++) {
    engine.camera.position.x += 1e-5; engine.camera.updateMatrixWorld(true); // recalcule le reflet à chaque image
    engine.overlay.animate(3 + i / 30, engine.settings); engine.renderFrame();
  }
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  return { ms: (performance.now() - started) / frames, calls: engine.renderer.info.render.calls, triangles: engine.renderer.info.render.triangles };
};
window.waterReady = true;

// Essai à la main : ?demo=riviere|cascade|lac|glace&live — souris pour tourner autour de l'eau.
const demo = params.get('demo');
if (demo || params.has('live')) {
  const demos = demo ? await (await fetch('./water-demos.json')).json() : {};
  await window.water.load(demos[demo] ?? null);
  const data = override.camera ?? {};
  engine.camera.position.fromArray(data.position ?? [0, 2, 10]); engine.camera.fov = data.fov ?? 45; engine.camera.updateProjectionMatrix();
  const orbit = new OrbitControls(engine.camera, view);
  orbit.target.fromArray(data.target ?? [0, 1, 0]); orbit.update();
  engine.setRunning(true);
}
