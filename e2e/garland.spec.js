import { test, expect } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { editorPlugin } from '../tools/editor-server.mjs';

let server, dir, origin;
test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'winterlight-garland-e2e-'));
  server = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-garland', logLevel: 'error', clearScreen: false,
    plugins: [editorPlugin({ dir })], server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  await server.listen();
  origin = server.resolvedUrls.local[0].replace(/\/$/, '');
});
test.afterAll(async () => { await server?.close(); if (dir) await rm(dir, { recursive: true, force: true }); });

test('une guirlande se dessine au clic, se règle par segment, se prolonge et s’annule', async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1500, height: 900 });
  const created = await page.request.post(`${origin}/__editor/scenes/essai`, { headers: { 'X-Winterlight-Editor': '1' },
    data: { format: 1, id: 'essai', base: 'fireplace', label: { fr: 'Essai' }, camera: { position: [0, 2.6, 9], target: [0, 2.3, 0], fov: 40 } } });
  expect(created.status()).toBe(201);
  await page.goto(`${origin}/editor.html?scene=essai`);
  await expect(page.locator('#ed-status')).toContainText(/prête|ready/, { timeout: 120000 });

  await page.locator('[data-rail=garlands]').click();
  await page.locator('.ed-garland').click();
  const box = await page.locator('#ed-canvas').boundingBox();
  const at = (u, v) => page.mouse.click(box.x + box.width * u, box.y + box.height * v);
  await page.locator('.ed-garland-follow input').uncheck();
  await at(.2, .3); await at(.5, .2); await at(.8, .3); await at(.8, .5);
  await expect(page.locator('.ed-garland-bar strong')).toContainText('4');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.ed-garland-bar strong')).toContainText('3');
  await page.keyboard.press('Enter');
  await expect(page.locator('.ed-garland-bar')).toHaveCount(0);
  const garland = () => page.evaluate(() => window.__editor.doc.elements.find(item => item.type === 'stringlights'));
  expect((await garland()).params.points).toHaveLength(3);
  // Accrochée au mur du fond, pas à une aide invisible proche de la caméra.
  const { position, params } = await garland();
  for (const point of params.points) expect(position[2] + point[2]).toBeLessThan(1);
  await expect(page.locator('.ed-garland-segment')).toHaveCount(2);

  await page.locator('[data-segment="0:shape"]').selectOption('spiral');
  await page.locator('[data-segment="0:blink"]').selectOption('jump');
  await page.locator('.ed-garland-segment').nth(1).evaluate(node => { node.open = true; });
  await page.locator('[data-segment="1:shape"]').selectOption('icicles');
  await page.locator('[data-segment="1:colors"]').selectOption('cold');
  expect((await garland()).params.segments).toEqual([{ shape: 'spiral', blink: 'jump' }, { shape: 'icicles', colors: 'cold' }]);
  // Le repère de caméra ne bouche pas la vue quand on regarde depuis la caméra de la scène.
  expect(await page.evaluate(() => window.__editor.viewport.cameraGizmo.visible)).toBe(false);
  if (process.env.GARLAND_SHOT) { await page.waitForTimeout(1500); await page.screenshot({ path: process.env.GARLAND_SHOT }); }

  await page.locator('.ed-inspector, #ed-inspector').getByRole('button', { name: /Prolonger dans la vue|Extend in the view/ }).click();
  await page.locator('.ed-garland-follow input').uncheck();
  await at(.85, .55); await page.keyboard.press('Enter');
  await expect.poll(async () => (await garland()).params.points.length).toBe(4);
  await page.locator('#ed-undo').click();
  await expect.poll(async () => (await garland()).params.points.length).toBe(3);

  // Suivi des reliefs : le fil passe devant la hotte grâce à des points ajoutés, retirés d'un seul Retour arrière.
  await page.locator('.ed-garland').click(); await at(.24, .27); await at(.8, .25);
  const bar = page.locator('.ed-garland-bar strong');
  await expect.poll(async () => Number.parseInt(await bar.textContent())).toBeGreaterThan(2);
  if (process.env.GARLAND_SHOT) { await page.waitForTimeout(1200); await page.screenshot({ path: process.env.GARLAND_SHOT.replace('.png', '-relief.png') }); }
  await page.keyboard.press('Backspace'); await expect(bar).toContainText('1'); await page.keyboard.press('Escape');

  // Échap abandonne sans rien ajouter.
  await page.locator('.ed-garland').click(); await at(.3, .3); await at(.6, .3); await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.__editor.doc.elements.filter(item => item.type === 'stringlights').length)).toBe(1);
  expect(await page.evaluate(() => window.__editor.viewport.overlay.holder('guirlande-apercu'))).toBeNull();
  expect(errors).toEqual([]);
});

test('une guirlande se pose automatiquement, prend un préréglage et ses points se déplacent', async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1500, height: 900 });
  const created = await page.request.post(`${origin}/__editor/scenes/essai-auto`, { headers: { 'X-Winterlight-Editor': '1' },
    data: { format: 1, id: 'essai-auto', base: 'fireplace', label: { fr: 'Essai auto' }, camera: { position: [0, 2.6, 9], target: [0, 2.3, 0], fov: 40 } } });
  expect(created.status()).toBe(201);
  await page.goto(`${origin}/editor.html?scene=essai-auto`);
  await expect(page.locator('#ed-status')).toContainText(/prête|ready/, { timeout: 120000 });
  const garland = () => page.evaluate(() => window.__editor.doc.elements.find(item => item.type === 'stringlights'));

  await page.locator('[data-rail=garlands]').click();
  await page.locator('[data-garland-preset="tradition"]').click();
  await page.locator('select[name="garland-placement"]').selectOption('ceiling');
  await page.locator('.ed-garland-auto').click();
  await expect.poll(async () => (await garland())?.params.points.length).toBe(4);
  expect((await garland()).params.decor).toContain('baubles');

  await page.locator('[data-preset="eucalyptus"]').click();
  await expect.poll(async () => (await garland()).params.foliage).toBe('eucalyptus');
  await page.locator('[data-field="decor"] input[value="bows"]').check();
  await expect.poll(async () => (await garland()).params.decor).toContain('bows');

  // Poignée : le deuxième point suit la souris, en un seul pas d'historique.
  const before = (await garland()).params.points[1];
  const spot = await page.evaluate(() => {
    const ed = window.__editor, element = ed.doc.elements.find(item => item.type === 'stringlights');
    const holder = ed.viewport.overlay.holder(element.id); holder.updateWorldMatrix(true, false);
    const p = holder.position.clone().set(...element.params.points[1]);
    holder.localToWorld(p).project(ed.viewport.camera);
    const rect = ed.viewport.canvas.getBoundingClientRect();
    return [rect.left + (p.x + 1) / 2 * rect.width, rect.top + (1 - p.y) / 2 * rect.height];
  });
  await page.mouse.move(...spot); await page.mouse.down(); await page.mouse.move(spot[0] + 90, spot[1] + 50, { steps: 4 }); await page.mouse.up();
  await expect.poll(async () => JSON.stringify((await garland()).params.points[1])).not.toBe(JSON.stringify(before));
  await page.locator('#ed-undo').click();
  await expect.poll(async () => JSON.stringify((await garland()).params.points[1])).toBe(JSON.stringify(before));
  if (process.env.GARLAND_SHOT) { await page.waitForTimeout(1500); await page.screenshot({ path: process.env.GARLAND_SHOT }); }
  expect(errors).toEqual([]);
});
