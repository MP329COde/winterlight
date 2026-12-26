// Banc du moteur : construit chaque scène avec le moteur de l'application et mesure le temps d'une image
// (synchronisée sur le GPU), les appels de dessin et les triangles. Piloté par tools/lab/bench.mjs.
import { Engine } from '../../src/engine.js';
import { defaults, profiles } from '../../src/settings.js';
import { SCENES } from '../../src/scene-registry.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function run(scene, profile, { width = 1600, height = 900, frames = 40, overrides = {}, without = [] } = {}) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `width:${width}px;height:${height}px;display:block`;
  document.body.replaceChildren(canvas);
  const errors = [];
  const settings = { ...defaults, ...profiles[profile], profile, scene, renderMode: 'realtime',
    automatic: false, adaptScale: false, adaptFps: false, adaptSnow: false, adaptAo: false, memoryLimit: 0, ...overrides };
  const started = performance.now();
  const engine = new Engine(canvas, settings, message => errors.push(String(message)));
  try {
    engine.apply(settings);
    engine.setRunning(false);
    await engine.overlay?.ready?.();
    // Isolement d'un défaut : éléments retirés par type avant la mesure.
    for (const [id, item] of engine.overlay?.items ?? []) if (without.includes(item.spec.type)) engine.overlay.removeElement(id);
    await engine.textures.ready?.();
    await sleep(600);
    const gl = engine.renderer.getContext(), pixel = new Uint8Array(4), info = engine.renderer.info;
    const frame = () => { engine.renderFrame(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); };
    frame(); frame();
    const buildMs = Math.round(performance.now() - started);
    const times = [];
    for (let i = 0; i < frames; i++) {
      engine.time += 1 / 60;
      const t = performance.now(); frame(); times.push(performance.now() - t);
    }
    info.autoReset = false; info.reset(); frame();
    const result = { scene, profile, buildMs, frameMs: +times.sort((a, b) => a - b)[frames >> 1].toFixed(2),
      p95: +times[Math.floor(frames * .95)].toFixed(2), calls: info.render.calls, triangles: info.render.triangles,
      geometries: info.memory.geometries, textures: info.memory.textures, size: `${canvas.width}×${canvas.height}`, errors };
    info.autoReset = true;
    engine.renderFrame();
    const thumb = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
    thumb.getContext('2d').drawImage(canvas, 0, 0, 640, 360);
    result.image = thumb.toDataURL('image/jpeg', .9);
    return result;
  } finally { engine.dispose(); canvas.remove(); }
}

window.bench = { scenes: () => [...SCENES], run };
window.benchReady = true;
