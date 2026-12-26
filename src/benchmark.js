// Mesure du temps d'une image sur cette machine : quelques images de la scène déjà construite, à
// définition fixe, avec une lecture d'un pixel pour attendre le GPU. Rien n'est transmis.
const WIDTH = 1280, HEIGHT = 720;
const BUDGET_MS = 700; // une machine lente ne doit pas rester figée

export async function benchmarkEngine(engine) {
  if (!engine || engine.disposed || engine.baking) return null;
  await engine.textures?.ready?.();
  // Shaders encore en compilation : la mesure porterait sur la compilation.
  for (let i = 0; engine.warming && i < 100; i++) await new Promise(done => setTimeout(done, 100));
  if (engine.disposed || engine.baking || engine.warming) return null;
  const gl = engine.renderer.getContext(), pixel = new Uint8Array(4);
  const frame = () => { engine.renderFrame(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); };
  const id = engine.beginBake(WIDTH, HEIGHT);
  try {
    frame(); frame();
    const times = [], start = performance.now();
    while (times.length < 24 && performance.now() - start < BUDGET_MS) {
      const before = performance.now();
      frame();
      times.push(performance.now() - before);
    }
    if (!times.length) return null;
    times.sort((a, b) => a - b);
    const settings = engine.settings;
    const level = settings.ao ? (settings.antialias === 'msaa' ? 'ultra' : 'high')
      : settings.shadows ? 'balanced' : settings.treeQuality === 'low' && settings.fireQuality === 'low' ? 'economy' : 'balanced';
    return { ms: times[times.length >> 1], level, megapixels: WIDTH * HEIGHT / 1e6 };
  } finally {
    engine.endBake(id);
  }
}
