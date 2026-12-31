// Banc de performance (développement uniquement) : coût d'une scène rendue par le moteur.
//   window.perf.run(id, { editor, profile }) → construction, coût d'une image, appels de dessin, triangles
import { Engine, prefetchStartupTextures } from '../../src/engine.js';
import { defaults, profiles } from '../../src/settings.js';
import { sceneDataFor, SCENES } from '../../src/scene-registry.js';

const view = document.querySelector('#view');
let engine;

class EditorLike extends Engine {
  get editing() { return true; }
  get sceneDataOverride() { return sceneDataFor(this.requested ?? this.settings); }
}

window.perf = {
  scenes: () => [...SCENES],
  get engine() { return engine; },
  async run(id, { editor = false, profile = 'high', frames = 90, override = {}, tweak = null } = {}) {
    engine?.dispose();
    const settings = { ...defaults, ...profiles[profile], profile, scene: id, renderMode: 'realtime', automatic: false, memoryLimit: 0, ...override };
    // Comme dans l'application : textures préparées par les workers, puis construction (seule bloquante).
    const warm0 = performance.now();
    await prefetchStartupTextures(settings);
    const warmed = Math.round(performance.now() - warm0);
    const t0 = performance.now();
    const Kind = editor ? EditorLike : Engine;
    engine = new Kind(view, settings, message => console.error(String(message)));
    engine.setRunning(false);
    const built = performance.now() - t0;
    await engine.overlay?.ready?.();
    await engine.textures.ready?.();
    await new Promise(resolve => setTimeout(resolve, 400));
    engine.apply(settings);
    for (let i = 0; engine.warming && i < 200; i++) await new Promise(resolve => setTimeout(resolve, 50));
    const ready = performance.now() - t0;
    const { renderer } = engine, gl = renderer.getContext(), pixel = new Uint8Array(4);
    const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    for (let i = 0; i < 4; i++) { engine.advance(1 / 60); engine.renderFrame(); }
    sync();
    if (tweak === 'noReflect') engine.floorReflection.render = () => {};
    let cpu = 0; const times = [];
    renderer.info.autoReset = false;
    for (let i = 0; i < frames; i++) {
      renderer.info.reset();
      const start = performance.now();
      engine.advance(1 / 60);
      const mid = performance.now();
      engine.renderFrame(); sync();
      cpu += mid - start; times.push(performance.now() - start);
    }
    const calls = renderer.info.render.calls, triangles = renderer.info.render.triangles;
    renderer.info.autoReset = true;
    times.sort((a, b) => a - b);
    let lights = 0, shadowed = 0, meshes = 0;
    engine.scene.traverseVisible(o => { if (o.isLight) { lights++; if (o.castShadow) shadowed++; } if (o.isMesh) meshes++; });
    return { id, warmed, built: Math.round(built), ready: Math.round(ready), ms: +times[times.length >> 1].toFixed(2), p95: +times[times.length * .95 | 0].toFixed(2),
      cpu: +(cpu / frames).toFixed(2), calls, ktris: Math.round(triangles / 1000), meshes, lights, shadowed,
      geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length,
      shadowAuto: renderer.shadowMap.autoUpdate };
  }
};
window.perfReady = true;
