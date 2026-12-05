import { test, expect } from '@playwright/test';

test('Windows reprend après perte du contexte sans lancer le garde-fou macOS', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('winterlight.settings.v1', JSON.stringify({ scene: 'tree', renderMode: 'realtime', stillWallpaper: false }));
    window.__intervals = [];
    const interval = window.setInterval;
    window.setInterval = (callback, delay, ...args) => {
      window.__intervals.push(delay);
      return interval(callback, delay, ...args);
    };
    window.__TAURI_INTERNALS__ = { invoke: async command => {
      if (command === 'library_installed') return [];
      if (command === 'get_wallpaper_settings' || command === 'get_host_state') return null;
      throw new Error(command);
    } };
  });
  await page.goto('/?wallpaper=1&platform=windows');
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-running', 'true');
  expect(await page.evaluate(() => window.__intervals)).not.toContain(45000);
  await canvas.evaluate(element => element.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
  await expect(canvas).toHaveAttribute('data-error', 'Le contexte graphique a été perdu.');
  await canvas.evaluate(element => element.dispatchEvent(new Event('webglcontextrestored')));
  await expect(canvas).not.toHaveAttribute('data-error');
  await expect(canvas).toHaveAttribute('data-running', 'true');
});

test('le bureau est rétabli avant la construction de l’aperçu', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('winterlight.settings.v1', JSON.stringify({
      scene: 'tree', renderMode: 'realtime', wallpaperEnabled: true, onboarded: true, language: 'fr'
    }));
    window.__startup = [];
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      if (this.id === 'scene' && args[0].startsWith('webgl')) window.__startup.push('preview');
      return getContext.apply(this, args);
    };
    window.__TAURI_INTERNALS__ = { invoke: async command => {
      window.__startup.push(command);
      if (command === 'library_installed') return [];
      if (command === 'begin_wallpaper_sync') return 1;
      if (command === 'get_desktop_capabilities') return {
        platform: 'windows', backend: 'workerw', wallpaperSupported: true, wallpaperActive: true,
        reason: '', monitors: [], host: {}, version: 'test'
      };
      return null;
    } };
  });
  await page.goto('/');
  await expect(page.locator('#wallpaper')).toHaveText('Désactiver le bureau');
  const events = await page.evaluate(() => window.__startup);
  expect(events.indexOf('set_wallpaper')).toBeGreaterThan(-1);
  expect(events.indexOf('set_wallpaper')).toBeLessThan(events.indexOf('preview'));
});
