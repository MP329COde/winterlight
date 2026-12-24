import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { test, expect } from './fixtures.js';
import { createManifest, INDEX_FORMAT, visualKey, visualSettings } from '../src/photo-bake.js';
import { defaults, validateSettings } from '../src/settings.js';

// Démo web et télé : télécharger une scène à l'avance, puis la lancer, même connexion coupée.
let files, folder;
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'winterlight-loops-'));
  const make = (name, args) => { const out = join(folder, name); execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30', ...args, out]); return readFileSync(out); };
  const video = make('loop.mp4', ['-frames:v', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']), poster = make('poster.webp', ['-frames:v', '1']);
  files = { 'index.json': { format: INDEX_FORMAT, entries: [] } };
  for (const [scene, label] of [['tree', 'Au pied du sapin'], ['forest', 'Forêt enneigée']]) {
    const settings = visualSettings(validateSettings({ ...defaults, scene }));
    const manifest = { ...createManifest({ key: visualKey(settings), variant: scene, scene, preset: 'draft', width: 320, height: 180, frames: 30, settings, bytes: video.length }), fps: 30, duration: 1 };
    files['index.json'].entries.push({ id: scene, dir: scene, scene, label, visualKey: manifest.key, settings: manifest.settings, width: 320, height: 180, frames: 30, fps: 30, video: 'loop.mp4', poster: 'poster.webp', bytes: video.length });
    Object.assign(files, { [`${scene}/loop.mp4`]: video, [`${scene}/poster.webp`]: poster, [`${scene}/manifest.json`]: manifest });
  }
});
test.afterAll(() => { if (folder) rmSync(folder, { recursive: true, force: true }); });

const TYPES = { json: 'application/json', mp4: 'video/mp4', webp: 'image/webp' };
async function serve(page) {
  const state = { offline: false, videos: 0 };
  await page.route('**/baked/**', route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/baked\//, ''), body = files[path];
    if (state.offline) return route.abort('internetdisconnected');
    if (!body) return route.fulfill({ status: 404, body: '' });
    if (path.endsWith('.mp4')) state.videos++;
    return route.fulfill({ contentType: TYPES[path.split('.').pop()], body: Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  });
  await page.addInitScript(() => { if (!localStorage.getItem('winterlight.settings.v1')) localStorage.setItem('winterlight.settings.v1', JSON.stringify({ language: 'fr', onboarded: true, scene: 'forest', renderMode: 'photographic' })); });
  return state;
}

test('une scène téléchargée se lance en plein cadre et reste disponible sans connexion', async ({ page, context }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const state = await serve(page);
  await page.goto('/');
  await page.locator('#loops-button').click();
  const dialog = page.locator('.loops-dialog'), card = dialog.locator('li').filter({ hasText: 'Au pied du sapin' });
  await expect(dialog.locator('li')).toHaveCount(2);
  await card.locator('.loops-main').click();
  await expect(card.locator('.loops-main')).toHaveText('Lancer');
  await expect(dialog.locator('.loops-count')).toContainText('1 sur 2');

  // Connexion coupée : l'application se rouvre et la scène gardée se lance.
  await page.waitForFunction(async () => (await navigator.serviceWorker?.getRegistration())?.active, null, { timeout: 30000 });
  // En développement, chaque module est un fichier : une ouverture en ligne les fait tous passer par le service worker.
  await page.reload();
  await expect(page.locator('#loops-button')).toBeVisible();
  await page.waitForTimeout(1500);
  state.offline = true; state.videos = 0;
  await context.setOffline(true);
  await page.reload();
  await page.locator('#loops-button').click();
  await expect(card.locator('.loops-main')).toHaveText('Lancer');
  await card.locator('.loops-main').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#preview')).toHaveClass(/tv-mode/);
  await expect(page.locator('#quick-scene')).toHaveValue('tree');
  await expect(page.locator('#photo-status')).toContainText('Boucle photographique', { timeout: 60000 });
  expect(state.videos).toBe(0);
  expect(errors).toEqual([]);
});

test('à la télécommande : les flèches parcourent le panneau, tout se télécharge, puis se supprime', async ({ page }) => {
  await serve(page);
  await page.goto('/#tv');
  await page.locator('.tv-start').click();
  await page.locator('[data-tv="loops"]').focus();
  await page.keyboard.press('Enter');
  const dialog = page.locator('.loops-dialog');
  await expect(dialog.locator('.loops-all')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.locator('.loops-main.ready')).toHaveCount(2);
  await expect(page.locator('#quick-scene')).toHaveValue('forest');
  await dialog.locator('.loops-close').focus();
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => !!document.activeElement.closest('.loops-dialog li'))).toBe(true);
  await dialog.locator('.loops-remove').first().click();
  await expect(dialog.locator('.loops-main.ready')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#preview')).toHaveClass(/tv-mode/);
});

test('la vidéo a les mêmes couleurs que son affiche', async ({ page }) => {
  await serve(page);
  await page.goto('/');
  const [poster, video] = await page.evaluate(async () => {
    const { PhotoPlayer } = await import('/src/photo-player.js');
    const { WebGLRenderer } = await import('/node_modules/three/build/three.module.js');
    const renderer = new WebGLRenderer({ preserveDrawingBuffer: true });
    renderer.setSize(320, 180, false);
    const manifest = await (await fetch('/baked/tree/manifest.json')).json();
    manifest.settings.grain = 0;
    const player = new PhotoPlayer({ manifest, video: '/baked/tree/loop.mp4', poster: '/baked/tree/poster.webp' });
    await player.ready();
    // Moyenne de chaque couleur sur l'image affichée.
    const mean = () => {
      player.render(renderer, 320, 180);
      const gl = renderer.getContext(), data = new Uint8Array(320 * 180 * 4), sum = [0, 0, 0];
      gl.readPixels(0, 0, 320, 180, gl.RGBA, gl.UNSIGNED_BYTE, data);
      data.forEach((value, i) => { if (i % 4 < 3) sum[i % 4] += value / (320 * 180); });
      return sum;
    };
    const decoded = player.presented[0];
    player.presented[0] = false;
    const still = mean();
    player.presented[0] = decoded;
    await new Promise(resolve => setTimeout(resolve, 500));
    const moving = mean();
    player.dispose(); renderer.dispose();
    return [still, moving];
  });
  expect(Math.max(...poster)).toBeGreaterThan(40);
  poster.forEach((value, i) => expect(Math.abs(value - video[i])).toBeLessThan(8));
});
