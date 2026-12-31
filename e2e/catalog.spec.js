import { test, expect } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { editorPlugin } from '../tools/editor-server.mjs';

let server, dir, origin;
test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'winterlight-catalog-e2e-'));
  server = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-catalog', logLevel: 'error', clearScreen: false,
    plugins: [editorPlugin({ dir })], server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  await server.listen();
  origin = server.resolvedUrls.local[0].replace(/\/$/, '');
});
test.afterAll(async () => { await server?.close(); if (dir) await rm(dir, { recursive: true, force: true }); });

test('le catalogue se cherche, pose un modèle fini et change la finition d’un élément choisi', async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (/Vignette impossible/.test(message.text())) errors.push(message.text()); });
  await page.setViewportSize({ width: 1500, height: 900 });
  const created = await page.request.post(`${origin}/__editor/scenes/essai`, { headers: { 'X-Winterlight-Editor': '1' },
    data: { format: 1, id: 'essai', base: 'fireplace', label: { fr: 'Essai' }, camera: { position: [0, 2.6, 9], target: [0, 2.3, 0], fov: 40 } } });
  expect(created.status()).toBe(201);
  await page.goto(`${origin}/editor.html?scene=essai`);
  await expect(page.locator('#ed-status')).toContainText(/prête|ready/, { timeout: 120000 });

  const dialog = page.locator('.mc-dialog'), last = () => page.evaluate(() => window.__editor.doc.elements.at(-1));
  await page.locator('.ed-catalog').click();
  await page.locator('[data-category="furniture"]').click();
  await dialog.locator('input[type=search]').fill('chesterfield');
  await dialog.locator('input[type=search]').fill('capitonné VELOURS');
  await expect(dialog.locator('.mc-card')).toHaveCount(2);
  await expect(dialog.locator('.mc-card img').first()).toHaveAttribute('src', /^blob:/, { timeout: 60000 });
  await dialog.locator('.mc-card').first().click();
  await expect(dialog).toBeHidden();
  const sofa = await last();
  expect(sofa).toMatchObject({ type: 'furniture', params: { item: 'chesterfield', fabric: 'velvet', color: '#6d1a28' } });

  // Un autre modèle donné au même élément : même place, même identifiant.
  await page.locator('.ed-catalog').click();
  await dialog.locator('input[type=search]').fill('canapé capitonné cognac');
  await expect(dialog.locator('.mc-card')).toHaveCount(1);
  await dialog.locator('.mc-apply').click();
  await expect(dialog).toBeHidden();
  const leather = await last();
  expect(leather.id).toBe(sofa.id);
  expect(leather.position).toEqual(sofa.position);
  expect(leather.params.fabric).toBe('leather');
  await page.locator('#ed-undo').click();
  await expect.poll(async () => (await last()).params.fabric).toBe('velvet');

  await page.locator('.ed-catalog').click();
  await dialog.locator('input[type=search]').fill('zzz');
  await expect(dialog.locator('.mc-card')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});
