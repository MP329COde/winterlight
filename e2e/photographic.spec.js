import { test, expect } from '@playwright/test';

// Page vide servie par le serveur de développement : le moteur est importé tel quel.
async function openFixture(page) {
  await page.route('**/__photo', route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><html><body style="margin:0"><canvas style="width:320px;height:180px;display:block"></canvas></body></html>' }));
  await page.goto('/__photo');
}

// Le préréglage « brouillon » est réduit pour que SwiftShader termine en quelques secondes.
async function bakeIn(page, extra = {}) {
  return page.evaluate(async extra => {
    const { Engine } = await import('/src/engine.js');
    const { validateSettings } = await import('/src/settings.js');
    const { BAKE_PRESETS } = await import('/src/photo-bake.js');
    Object.assign(BAKE_PRESETS.draft, { seconds: .25, overlap: 2, samples: 2, megapixels: .05 });
    const settings = validateSettings({ scene: 'tree', renderMode: 'photographic', bakeQuality: 'draft', ...extra });
    const states = [];
    let last = null;
    const engine = new Engine(document.querySelector('canvas'), settings, () => {}, stats => {
      last = stats.photo; if (states.at(-1) !== stats.photo.state) states.push(stats.photo.state);
    });
    engine.setRunning(false);
    const started = performance.now();
    while (engine.photo.state !== 'ready' && engine.photo.state !== 'error' && performance.now() - started < 150000)
      await new Promise(resolve => setTimeout(resolve, 100));
    const result = { states, state: engine.photo.state, source: engine.photo.source, error: engine.photo.error,
      manifest: engine.photo.player?.manifest, stats: last, seconds: (performance.now() - started) / 1000 };
    if (engine.photo.state === 'ready') {
      engine.render();
      const gl = engine.renderer.getContext();
      const pixels = new Uint8Array(4 * 64);
      gl.readPixels(engine.canvas.width / 2 - 4, engine.canvas.height / 2 - 4, 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      result.lit = pixels.some((value, i) => i % 4 !== 3 && value > 20);
      // Le temps avance sans recalculer la scène : seule la boucle est diffusée.
      const before = engine.time;
      engine.time += 1 / 24;
      engine.render();
      result.advanced = engine.time > before;
      result.frames = await Promise.all(result.manifest.files.map(async (_, i) => {
        const blob = await engine.photo.player.loadFrame(i);
        return [...new Uint8Array(await blob.arrayBuffer())];
      }));
    }
    engine.dispose();
    return result;
  }, extra);
}

test('le mode photographique précalcule la scène, la met en cache puis la diffuse', async ({ page }) => {
  test.setTimeout(360000);
  await openFixture(page);
  await page.evaluate(async () => (await import('/src/photo-store.js')).clearCache());
  const baked = await bakeIn(page);
  expect(baked.error).toBeNull();
  expect(baked.state).toBe('ready');
  expect(baked.source).toBe('bake');
  expect(baked.states).toContain('baking');
  expect(baked.manifest.camera).toBe('fixed');
  expect(baked.manifest.frames).toBe(6);
  expect(baked.manifest.samples).toBe(2);
  expect(baked.lit).toBe(true);
  expect(baked.advanced).toBe(true);
  expect(baked.stats).toMatchObject({ state: 'ready', source: 'bake', width: baked.manifest.width });

  // Même scène : le précalcul est relu depuis le cache local, sans nouveau calcul.
  const cached = await bakeIn(page);
  expect(cached.state).toBe('ready');
  expect(cached.source).toBe('cache');
  expect(cached.states).not.toContain('baking');
  expect(cached.manifest.key).toBe(baked.manifest.key);

  // Précalcul livré par la CI : servi depuis public/baked, sans cache local.
  const dir = `${baked.manifest.key}-ci`;
  await page.route('**/baked/index.json', route => route.fulfill({ contentType: 'application/json',
    body: JSON.stringify({ format: 1, entries: { [baked.manifest.key]: [{ dir, width: baked.manifest.width, height: baked.manifest.height }] } }) }));
  await page.route(`**/baked/${dir}/manifest.json`, route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(baked.manifest) }));
  await page.route(`**/baked/${dir}/frame-*`, route => {
    const index = Number(route.request().url().match(/frame-(\d+)/)[1]);
    route.fulfill({ contentType: baked.manifest.type, body: Buffer.from(baked.frames[index]) });
  });
  await page.reload();
  await page.evaluate(async () => (await import('/src/photo-store.js')).clearCache());
  const shipped = await bakeIn(page);
  expect(shipped.state).toBe('ready');
  expect(shipped.source).toBe('ci');
  expect(shipped.states).not.toContain('baking');
});

test('le mode temps réel reste disponible et n’utilise aucun précalcul', async ({ page }) => {
  await openFixture(page);
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const { validateSettings } = await import('/src/settings.js');
    const engine = new Engine(document.querySelector('canvas'), validateSettings({ scene: 'tree', renderMode: 'realtime' }), () => {});
    engine.setRunning(false);
    const state = engine.photo.state;
    const before = engine.time;
    engine.advance(.1);
    engine.dispose();
    return { state, advanced: engine.time - before };
  });
  expect(result.state).toBe('off');
  expect(result.advanced).toBeCloseTo(.1);
});
