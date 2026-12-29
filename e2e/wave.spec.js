import { test, expect } from './fixtures.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { editorPlugin } from '../tools/editor-server.mjs';

// Vague 8 : mode Simple/Avancé de l'app, réglages fins et préréglages, animal, mode de l'éditeur.
const light = { renderMode: 'realtime', language: 'fr', onboarded: true, profile: 'minimal', fps: 10, scale: .35, maxPixels: .5,
  particles: 0, shadows: false, fireQuality: 'low', treeQuality: 'low', bloom: false, ao: false, antialias: 'off',
  shadowQuality: 'low', textureQuality: 'low', uiMode: 'simple' };
const settingsOf = page => page.evaluate(() => JSON.parse(localStorage.getItem('winterlight.settings.v1')));
const pageErrors = page => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return errors;
};

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(settings => {
    if (!localStorage.getItem('winterlight.settings.v1')) localStorage.setItem('winterlight.settings.v1', JSON.stringify(settings));
  }, light);
});

test('le mode Simple masque les réglages avancés et le mode Avancé les affiche', async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto('/');
  await expect(page.locator('[data-ui-mode-choice="simple"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('nav a[href="#performances"]')).toBeHidden();
  await expect(page.locator('#gpuTempLimit')).toBeHidden();
  await page.locator('[data-ui-mode-choice="advanced"]').click();
  await expect(page.locator('[data-ui-mode-choice="advanced"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('nav a[href="#performances"]')).toBeVisible();
  await expect.poll(async () => (await settingsOf(page)).uiMode).toBe('advanced');
  await page.locator('[data-ui-mode-choice="simple"]').click();
  await expect(page.locator('nav a[href="#performances"]')).toBeHidden();
  await expect.poll(async () => (await settingsOf(page)).uiMode).toBe('simple');
  expect(errors).toEqual([]);
});

test('la personnalisation expose les réglages fins en Avancé et une couleur de mur est enregistrée', async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto('/');
  await page.locator('[data-ui-mode-choice="advanced"]').click();
  await page.locator('a[href="#personnalisation"]').click();
  const wallTint = page.locator('#fine-tune details', { hasText: 'Murs de la pièce' }).locator('input[type="color"]').first();
  await page.locator('#fine-tune details', { hasText: 'Murs de la pièce' }).locator('summary').click();
  await expect(wallTint).toBeVisible();
  await wallTint.fill('#336699');
  await expect.poll(async () => (await settingsOf(page)).decorOverrides?.wallModel?.tint).toBe('#336699');
  expect(errors).toEqual([]);
});

test('un préréglage s’enregistre sous un nom et s’applique de nouveau', async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto('/');
  await page.locator('[data-ui-mode-choice="advanced"]').click();
  await page.locator('a[href="#personnalisation"]').click();
  const wallSection = page.locator('#fine-tune details', { hasText: 'Murs de la pièce' });
  await wallSection.locator('summary').click();
  await wallSection.locator('input[type="color"]').first().fill('#336699');
  await expect.poll(async () => (await settingsOf(page)).decorOverrides?.wallModel?.tint).toBe('#336699');

  await page.locator('a[href="#apparence"]').click();
  await page.locator('#preset-name').fill('Bleu nuit');
  await page.locator('#preset-save').click();
  await expect(page.locator('#preset-status')).toContainText('Bleu nuit');
  await expect(page.locator('#preset-list li', { hasText: 'Bleu nuit' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('winterlight.presets.v1') ?? '[]').length)).toBe(1);

  // On défait la couleur, puis le préréglage la rétablit.
  await page.locator('a[href="#personnalisation"]').click();
  await wallSection.locator('.fine-tune-reset').first().click();
  await expect.poll(async () => (await settingsOf(page)).decorOverrides?.wallModel?.tint).toBeUndefined();
  await page.locator('a[href="#apparence"]').click();
  await page.locator('#preset-list li', { hasText: 'Bleu nuit' }).locator('[data-preset-action="apply"]').click();
  await expect.poll(async () => (await settingsOf(page)).decorOverrides?.wallModel?.tint).toBe('#336699');
  expect(errors).toEqual([]);
});

test('le sélecteur d’animal près de la cheminée se règle et se retient', async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto('/');
  await page.locator('a[href="#personnalisation"]').click();
  await expect(page.locator('#pet')).toBeVisible();
  await expect(page.locator('#pet option')).toHaveCount(4);
  await page.locator('#pet').selectOption('dog');
  await expect.poll(async () => (await settingsOf(page)).pet).toBe('dog');
  await page.locator('#pet').selectOption('none');
  await expect.poll(async () => (await settingsOf(page)).pet).toBe('none');
  expect(errors).toEqual([]);
});

test.describe('éditeur : mode et atelier des modèles', () => {
  let server, dir, origin;
  test.beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'winterlight-wave-e2e-'));
    server = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-editor', logLevel: 'error', clearScreen: false,
      plugins: [editorPlugin({ dir })], server: { host: '127.0.0.1', port: 0, watch: { ignored: [`${dir}/**`] } } });
    await server.listen();
    origin = server.resolvedUrls.local[0].replace(/\/$/, '');
  });
  test.afterAll(async () => {
    await server?.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  test('le sélecteur à trois modes change le niveau et l’atelier des modèles passe en Avancé', async ({ page }) => {
    test.setTimeout(240000);
    const errors = pageErrors(page);
    await page.addInitScript(() => localStorage.removeItem('winterlight.editor.mode'));
    await page.goto(`${origin}/editor.html?scene=fireplace`);
    const modes = page.locator('.ed-level-modes [data-editor-mode]');
    await expect(modes).toHaveCount(3);
    await expect(page.locator('.ed-level-modes [data-editor-mode="simple"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-rail=workshops]').click();
    await page.locator('.lp-card', { hasText: 'Sapins et décor' }).click();
    await expect(page.locator('.ed-level-modes [data-editor-mode="advanced"]')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('winterlight.editor.mode'))).toBe('advanced');
    await page.locator('.ed-level-modes [data-editor-mode="expert"]').click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('winterlight.editor.mode'))).toBe('expert');
    // L'export n'existe que sur la scène : retour depuis l'atelier.
    await page.locator('.ed-tab[data-tab=scene]').click();
    const exportItem = page.getByRole('menuitem', { name: 'Exporter le JSON' });
    await page.locator('#ed-more').click();
    await expect(exportItem).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('.ed-level-modes [data-editor-mode="simple"]').click();
    await page.locator('#ed-more').click();
    await expect(exportItem).toBeHidden();
    expect(errors).toEqual([]);
  });
});
