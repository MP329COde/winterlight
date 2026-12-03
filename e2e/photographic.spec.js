import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Les boucles sont précalculées au build : ce test en produit une, minuscule, avec
// le vrai pipeline (tools/bake.mjs → H.264), puis vérifie que l'application la
// diffuse sans jamais rien précalculer elle-même. Un dossier par worker, hors de
// test-results/ que Playwright nettoie.
let baked;
// Un seul worker précalcule la boucle de test (deux en parallèle doublaient le temps de rendu logiciel).
test.describe.configure({ mode: 'serial' });

test.beforeAll(({}, testInfo) => {
  test.setTimeout(900000);
  baked = join(tmpdir(), `winterlight-baked-e2e-${process.pid}-${testInfo.workerIndex}`);
  if (existsSync(join(baked, 'tree', 'loop.mp4'))) return;
  const result = spawnSync(process.execPath, ['tools/bake.mjs', '--variants', 'tree', '--preset', 'draft', '--seconds', '0.25',
    '--size', '320x180', '--out', baked], { encoding: 'utf8', timeout: 840000 });
  if (result.status !== 0) throw new Error(`Précalcul de test impossible :\n${result.stdout}\n${result.stderr}`);
});

test.afterAll(() => { if (baked) rmSync(baked, { recursive: true, force: true }); });

const TYPES = { json: 'application/json', mp4: 'video/mp4', webp: 'image/webp' };
async function serveBaked(page, { index = true } = {}) {
  await page.route('**/baked/**', route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/baked\//, '');
    const file = join(baked, path);
    if ((!index && path === 'index.json') || path.includes('..') || !existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: TYPES[path.split('.').pop()] ?? 'application/octet-stream', body: readFileSync(file) });
  });
}

// Page vide servie par le serveur de développement : le moteur est importé tel quel.
async function openFixture(page) {
  await page.route('**/__photo', route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><html><body style="margin:0"><canvas style="width:320px;height:180px;display:block"></canvas></body></html>' }));
  await page.goto('/__photo');
}

async function playIn(page, extra = {}) {
  return page.evaluate(async extra => {
    const { Engine } = await import('/src/engine.js');
    const { validateSettings } = await import('/src/settings.js');
    const baker = await import('/src/photo-baker.js');
    const settings = validateSettings({ scene: 'tree', renderMode: 'photographic', ...extra });
    const states = [];
    let last = null;
    const engine = new Engine(document.querySelector('canvas'), settings, () => {}, stats => {
      last = stats.photo; if (states.at(-1) !== stats.photo.state) states.push(stats.photo.state);
    });
    const started = performance.now();
    while (!['ready', 'unavailable', 'error'].includes(engine.photo.state) && performance.now() - started < 60000)
      await new Promise(resolve => setTimeout(resolve, 50));
    const result = { states, state: engine.photo.state, source: engine.photo.source, exact: engine.photo.exact,
      error: engine.photo.error ?? null, stats: last, bakeExported: typeof baker.bakeLoop === 'function' };
    if (engine.photo.state === 'ready') {
      const player = engine.photo.player;
      result.manifest = player.manifest;
      // La vidéo cadence le rendu : aucune boucle d'animation du moteur pendant la diffusion.
      await player.relayReady;
      player.loops = 0; player.restarts = 0;
      let frames = 0;
      const render = engine.render.bind(engine);
      engine.render = () => { frames++; render(); };
      const t0 = player.time;
      await new Promise(resolve => setTimeout(resolve, 1600));
      result.framesRendered = frames;
      result.scheduled = !!(engine.frame || engine.timer);
      result.timeMoved = player.time !== t0;
      // La boucle de 0,5 s a tourné plusieurs fois : les deux vidéos se sont relayées sans reprise de secours.
      result.loops = player.loops;
      result.restarts = player.restarts;
      result.playingVideos = player.videos.filter(video => !video.paused).length;
      engine.render = render;
      engine.render();
      const gl = engine.renderer.getContext();
      const pixels = new Uint8Array(4 * 64);
      gl.readPixels(engine.canvas.width / 2 - 4, engine.canvas.height / 2 - 4, 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      result.lit = pixels.some((value, i) => i % 4 !== 3 && value > 20);
      engine.setRunning(false);
      result.pausedAfterStop = player.videos.every(video => video.paused);
    } else {
      const before = engine.time;
      await new Promise(resolve => setTimeout(resolve, 500));
      result.realtimeAdvanced = engine.time > before;
    }
    engine.dispose();
    return result;
  }, extra);
}

test('le mode photographique diffuse la boucle livrée, cadencée par la vidéo', async ({ page }) => {
  test.setTimeout(360000);
  await serveBaked(page);
  await openFixture(page);
  const played = await playIn(page);
  expect(played.error).toBeNull();
  expect(played.state).toBe('ready');
  expect(played.source).toBe('ci');
  expect(played.exact).toBe(true);
  expect(played.states).not.toContain('baking');
  expect(played.manifest).toMatchObject({ camera: 'fixed', video: 'loop.mp4', codec: 'avc1', frames: 6 });
  expect(played.stats).toMatchObject({ state: 'ready', source: 'ci', exact: true, width: played.manifest.width });
  expect(played.lit).toBe(true);
  expect(played.timeMoved).toBe(true);
  expect(played.framesRendered).toBeGreaterThan(5);
  expect(played.scheduled).toBe(false);
  expect(played.loops).toBeGreaterThanOrEqual(2);
  expect(played.restarts).toBe(0);
  expect(played.playingVideos).toBe(1);
  expect(played.pausedAfterStop).toBe(true);
});

test('des réglages absents de la boucle livrée passent en temps réel et le signalent', async ({ page }) => {
  test.setTimeout(120000);
  await serveBaked(page);
  await openFixture(page);
  // Une boucle précalculée ne peut pas montrer ce réglage : le rendu bascule en temps réel (jamais d'image qui l'ignore).
  const played = await playIn(page, { ornamentPalette: 'nordic' });
  expect(played.state).toBe('unavailable');
  expect(played.stats.reason).toBe('custom');
  expect(played.realtimeAdvanced).toBe(true);
});

test('sans boucle livrée, l’application reste en temps réel sans rien précalculer', async ({ page }) => {
  test.setTimeout(120000);
  await serveBaked(page, { index: false });
  await openFixture(page);
  const result = await playIn(page);
  expect(result.state).toBe('unavailable');
  expect(result.states).not.toContain('baking');
  expect(result.realtimeAdvanced).toBe(true);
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
