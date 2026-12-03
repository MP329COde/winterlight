import { test, expect } from '@playwright/test';
import { showAllPages } from './all-pages.js';

// Fonctions ajoutées : rotation des favoris, personnalisation, mode présentation, économiseur.
const light = { renderMode: 'realtime', uiMode: 'advanced', language: 'fr', onboarded: true, profile: 'minimal', fps: 10, scale: .35, maxPixels: .5,
  particles: 0, shadows: false, fireQuality: 'low', treeQuality: 'low', bloom: false, ao: false, antialias: 'off',
  shadowQuality: 'low', textureQuality: 'low' };
const settingsOf = page => page.evaluate(() => JSON.parse(localStorage.getItem('winterlight.settings.v1')));

test.beforeEach(async ({ page }) => {
  await showAllPages(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(settings => {
    if (!localStorage.getItem('winterlight.settings.v1')) localStorage.setItem('winterlight.settings.v1', JSON.stringify(settings));
  }, light);
});

test('la rotation choisit un favori et le conserve', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-favorite="forest"]').click();
  await expect(page.locator('#rotation-hint')).toBeHidden();
  await page.locator('#rotation').selectOption('daily');
  await expect(page.locator('#rotation-hint')).toBeVisible(); // un seul favori
  await page.locator('[data-favorite="night"]').click();
  await expect(page.locator('#rotation-hint')).toBeHidden();
  await expect.poll(async () => ['forest', 'night'].includes((await settingsOf(page)).scene)).toBe(true);
  expect((await settingsOf(page)).rotation).toBe('daily');
});

test('le prénom du cadeau et la photo du cadre sont enregistrés puis retirés', async ({ page }) => {
  await page.goto('/');
  await page.locator('#giftName').fill('Léa <b>');
  await expect.poll(async () => (await settingsOf(page)).giftName).toBe('Léa b');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await page.locator('#framePhoto-file').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#framePhoto-remove')).toBeVisible();
  expect((await settingsOf(page)).framePhoto).toMatch(/^[a-z0-9]+$/);
  expect(await page.evaluate(() => localStorage.getItem('winterlight.photo.v1')?.startsWith('data:image/jpeg'))).toBe(true);
  await page.locator('#framePhoto-remove').click();
  await expect(page.locator('#framePhoto-remove')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('winterlight.photo.v1'))).toBeNull();
  await expect(page.locator('#error')).toBeHidden();
});

test('le mode présentation passe en plein écran avec horloge et en ressort', async ({ page }) => {
  await page.goto('/');
  await page.locator('#presentation').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe('preview');
  await expect(page.locator('#preview .wl-clock')).toBeVisible();
  await expect(page.locator('#scene')).toHaveClass(/wl-drift/);
  await page.evaluate(() => document.exitFullscreen());
  await expect(page.locator('#preview .wl-clock')).toHaveCount(0);
  await expect(page.locator('#preview')).not.toHaveClass(/presenting/);
});

test('l’économiseur d’écran affiche l’horloge, que l’on peut masquer', async ({ page }) => {
  await page.goto('/?screensaver');
  await expect(page.locator('.wl-clock')).toBeVisible();
  await expect(page.locator('canvas')).toHaveClass(/wl-drift/);
  await page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem('winterlight.settings.v1'));
    localStorage.setItem('winterlight.settings.v1', JSON.stringify({ ...settings, screensaverClock: false }));
  });
  await page.reload();
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.locator('.wl-clock')).toHaveCount(0);
});

test('la bibliothèque indique qu’elle est réservée à l’application de bureau', async ({ page }) => {
  await page.goto('/');
  await page.locator('a[href="#bibliotheque"]').click();
  await expect(page.locator('#library-status')).toContainText('application de bureau');
  await expect(page.locator('#library-refresh')).toBeHidden();
});
