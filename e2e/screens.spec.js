import { test, expect } from './fixtures.js';

// Profils par écran (src/screen-profiles*.js, stockage « winterlight.screens.v1 »).
const KEY = 'winterlight.screens.v1';
const MONITORS = [
  { id: 'A', name: 'Écran A', width: 1920, height: 1080, primary: true, active: false },
  { id: 'B', name: 'Écran B', width: 2560, height: 1440, primary: false, active: false },
  { id: 'C', name: 'Écran C', width: 1280, height: 720, primary: false, active: false }
];
const base = {
  renderMode: 'realtime', language: 'fr', onboarded: true, profile: 'minimal', uiMode: 'advanced', scene: 'tree', stillWallpaper: false,
  fps: 10, scale: .35, maxPixels: .5, particles: 0, shadows: false, bloom: false, ao: false, fire: false, smoke: false, embers: false,
  wallpaperMonitors: ['A', 'B', 'C'], wallpaperLayout: 'duplicate'
};

async function openDesktop(page, { screens } = {}) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(([settings, screens, monitors]) => {
    if (!sessionStorage.getItem('wl-seeded')) {
      sessionStorage.setItem('wl-seeded', '1');
      localStorage.setItem('winterlight.settings.v1', JSON.stringify(settings));
      if (screens) localStorage.setItem('winterlight.screens.v1', screens);
    }
    window.__syncs = [];
    window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
      if (command === 'get_desktop_capabilities') return {
        platform: 'windows', backend: 'workerw', wallpaperSupported: true, wallpaperActive: false, reason: '', monitors, host: {}, version: 'test'
      };
      if (command === 'begin_wallpaper_sync') return 1;
      if (command === 'sync_wallpaper_settings') { window.__syncs.push(args.settings); return null; }
      if (command === 'library_installed') return [];
      return null;
    } };
  }, [base, screens ?? null, MONITORS]);
  await page.goto('/#bureau');
  await expect(page.locator('#monitor-list .sp')).toHaveCount(3);
}
const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), KEY);
const block = (page, name) => page.locator('.sp', { has: page.locator('.sp-owner', { hasText: name }) });

test('chaque écran a son bloc « Personnaliser cet écran », replié, accessible au clavier', async ({ page }) => {
  await openDesktop(page);
  const a = block(page, 'Écran A');
  await expect(a.locator('summary')).toHaveText('Personnaliser cet écran');
  await expect(a).not.toHaveAttribute('open', '');
  await a.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(a).toHaveAttribute('open', '');
  const group = a.getByRole('group', { name: /Personnaliser cet écran/ });
  await expect(group).toBeVisible();
  await expect(group.getByLabel('Ambiance d’image')).toBeVisible();
  await expect(group.getByLabel('Qualité graphique')).toBeVisible();
  await expect(group.getByRole('checkbox', { name: 'Luminosité' })).toBeVisible();
  await expect(group.getByRole('checkbox', { name: 'Images par seconde max' })).toBeVisible();
  await expect(group.getByRole('checkbox', { name: 'Résolution' })).toBeVisible();
  await expect(group.getByRole('checkbox', { name: 'Particules' })).toBeVisible();
  await expect(group.getByRole('switch', { name: /Mettre cet écran en pause/ })).toBeVisible();
  await expect(group.getByLabel('Rotation des favoris')).toBeVisible();
  await expect(group.getByRole('button', { name: 'Copier vers les autres écrans' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'Réinitialiser cet écran' })).toBeVisible();
});

test('les réglages d’un écran sont enregistrés localement, joints à la synchronisation et propres à cet écran', async ({ page }) => {
  await openDesktop(page);
  const b = block(page, 'Écran B');
  await b.locator('summary').click();
  await b.getByLabel('Ambiance d’image').selectOption('frost');
  await b.getByLabel('Qualité graphique').selectOption('economy');
  await b.getByRole('checkbox', { name: 'Images par seconde max' }).check();
  await b.getByRole('checkbox', { name: 'Particules' }).check();
  await b.getByRole('switch', { name: /Mettre cet écran en pause/ }).check();
  await b.getByLabel('Rotation des favoris').selectOption('off');
  await expect.poll(() => stored(page)).toMatchObject({ version: 1, screens: { B: { look: 'frost', quality: 'economy', paused: true, rotation: 'off', pinned: 'tree' } } });
  const saved = await stored(page);
  expect(saved.screens.B.fps).toBeGreaterThanOrEqual(5);
  expect(saved.screens.B.particles).not.toBeNull();
  expect(Object.keys(saved.screens)).toEqual(['B']);
  await expect(b).toHaveClass(/sp-custom/);
  await expect(block(page, 'Écran A')).not.toHaveClass(/sp-custom/);
  // Le profil part avec les réglages vers les fonds natifs, sans modifier les réglages eux-mêmes.
  await expect.poll(() => page.evaluate(() => window.__syncs.at(-1) && JSON.parse(window.__syncs.at(-1)).__screenProfiles?.B?.look)).toBe('frost');
  const settingsKeys = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('winterlight.settings.v1'))));
  expect(settingsKeys).not.toContain('__screenProfiles');
  // Rechargement : le profil est restitué.
  await page.reload();
  await expect(page.locator('#monitor-list .sp')).toHaveCount(3);
  await block(page, 'Écran B').locator('summary').click();
  await expect(block(page, 'Écran B').getByLabel('Ambiance d’image')).toHaveValue('frost');
  await expect(block(page, 'Écran B').getByRole('switch', { name: /Mettre cet écran en pause/ })).toBeChecked();
});

test('copier vers les autres écrans puis réinitialiser un écran', async ({ page }) => {
  await openDesktop(page);
  const a = block(page, 'Écran A');
  await a.locator('summary').click();
  await a.getByLabel('Ambiance d’image').selectOption('cozy');
  await a.getByRole('switch', { name: /Mettre cet écran en pause/ }).check();
  await a.getByRole('button', { name: 'Copier vers les autres écrans' }).click();
  await expect(page.locator('.sp-status')).toContainText('2');
  await expect.poll(async () => Object.keys((await stored(page)).screens).sort()).toEqual(['A', 'B', 'C']);
  const copied = await stored(page);
  expect(copied.screens.B).toEqual(copied.screens.A);
  // Le focus revient sur le bouton après le redessin de la liste.
  await expect(block(page, 'Écran A').getByRole('button', { name: 'Copier vers les autres écrans' })).toBeFocused();
  const c = block(page, 'Écran C');
  await c.locator('summary').click();
  await expect(c.getByLabel('Ambiance d’image')).toHaveValue('cozy');
  await c.getByRole('button', { name: 'Réinitialiser cet écran' }).click();
  await expect.poll(async () => Object.keys((await stored(page)).screens).sort()).toEqual(['A', 'B']);
  await expect(block(page, 'Écran C').getByLabel('Ambiance d’image')).toHaveValue('');
  await expect(block(page, 'Écran C')).not.toHaveClass(/sp-custom/);
});

test('un stockage corrompu ou démesuré est ignoré sans casser la page', async ({ page }) => {
  await openDesktop(page, { screens: '{pas du json' });
  await block(page, 'Écran A').locator('summary').click();
  await expect(block(page, 'Écran A').getByLabel('Ambiance d’image')).toHaveValue('');
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ version: 1, screens: { A: { look: 'frost', fps: 99999, particles: 'x' }, ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`m${i}`, { paused: true }])) } })), KEY);
  await page.reload();
  await expect(page.locator('#monitor-list .sp')).toHaveCount(3);
  await block(page, 'Écran A').locator('summary').click();
  await expect(block(page, 'Écran A').getByLabel('Ambiance d’image')).toHaveValue('frost');
  await expect(block(page, 'Écran A').getByRole('checkbox', { name: 'Images par seconde max' })).toBeChecked();
  await expect(block(page, 'Écran A').locator('output').nth(0)).toBeVisible();
});

// ——— Fenêtres de fond (src/wallpaper.js) ———
const wallpaperSettings = { ...base, scene: 'tree' };
async function seed(context, screens) {
  await context.addInitScript(([settings, screens]) => {
    localStorage.setItem('winterlight.settings.v1', JSON.stringify(settings));
    if (screens) localStorage.setItem('winterlight.screens.v1', JSON.stringify(screens));
  }, [wallpaperSettings, screens]);
}

test('un fond lit le profil de son écran : pause et scène propres, les autres écrans inchangés', async ({ context }) => {
  await seed(context, { version: 1, screens: { B: { paused: true, rotation: 'off', pinned: 'forest' } } });
  const a = await context.newPage();
  await a.goto('/?wallpaper=1&screen=A');
  await expect(a.locator('canvas')).toHaveAttribute('data-running', 'true', { timeout: 60000 });
  await expect(a.locator('canvas')).toHaveAttribute('data-scene', 'tree');
  await a.close(); // libère le processeur logiciel avant de lancer le second fond
  const b = await context.newPage();
  await b.goto('/?wallpaper=1&screen=B');
  await expect(b.locator('canvas')).toHaveAttribute('data-running', 'false', { timeout: 60000 });
  await expect(b.locator('canvas')).toHaveAttribute('data-scene', 'forest');
});

test('le fond réagit en direct à un changement de profil (événement storage)', async ({ context }) => {
  await seed(context, null);
  const wallpaper = await context.newPage();
  await wallpaper.goto('/?wallpaper=1&screen=B');
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-running', 'true', { timeout: 60000 });
  const other = await context.newPage();
  await other.goto('/?wallpaper=1&screen=A');
  await other.evaluate(key => localStorage.setItem(key, JSON.stringify({ version: 1, screens: { B: { paused: true } } })), KEY);
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-running', 'false');
  await other.evaluate(key => localStorage.setItem(key, JSON.stringify({ version: 1, screens: {} })), KEY);
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-running', 'true');
});

test('dans l’application de bureau, le profil arrive avec les réglages synchronisés', async ({ page }) => {
  await page.addInitScript(settings => {
    localStorage.setItem('winterlight.settings.v1', JSON.stringify(settings));
    const payload = screens => JSON.stringify({ ...settings, __screenProfiles: screens });
    window.__payload = payload;
    window.__TAURI_INTERNALS__ = { invoke: async command => {
      if (command === 'library_installed') return [];
      if (command === 'get_wallpaper_settings') return [1, 1, payload({ B: { paused: true } })];
      return null;
    } };
  }, wallpaperSettings);
  await page.goto('/?wallpaper=1&screen=B');
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-running', 'false', { timeout: 60000 });
  await page.evaluate(() => window.__winterlightApplySettings(1, 2, window.__payload({})));
  await expect(canvas).toHaveAttribute('data-running', 'true');
  await page.evaluate(() => window.__winterlightApplySettings(1, 3, window.__payload({ B: { paused: true } })));
  await expect(canvas).toHaveAttribute('data-running', 'false');
  // Une charge sans le champ (ancienne application) conserve le dernier profil connu.
  await page.evaluate(settings => window.__winterlightApplySettings(1, 4, JSON.stringify(settings)), wallpaperSettings);
  await expect(canvas).toHaveAttribute('data-running', 'false');
  await expect(canvas).not.toHaveAttribute('data-error', /.+/);
});
