import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Personnalisation locale des pages (src/page-customize.js, stockage « winterlight.layout.v1 »).
const settings = mode => ({
  renderMode: 'realtime', language: 'fr', onboarded: true, profile: 'minimal', uiMode: mode,
  fps: 10, scale: .35, maxPixels: .5, particles: 0, shadows: false, bloom: false, ao: false,
  fire: false, smoke: false, embers: false
});
async function open(page, hash = '', { mode = 'advanced', layout } = {}) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(([mode, settingsValue, layout]) => {
    if (!sessionStorage.getItem('wl-seeded')) {
      sessionStorage.setItem('wl-seeded', '1');
      localStorage.setItem('winterlight.settings.v1', JSON.stringify(settingsValue));
      if (layout) localStorage.setItem('winterlight.layout.v1', layout);
    }
  }, [mode, settings(mode), layout]);
  await page.goto(`/${hash}`);
  await expect(page.locator('.wl-customize-button')).toBeVisible();
  // Le mode Simple/Avancé est appliqué une fois l'interface démarrée.
  await expect(page.locator(`html[data-ui-mode="${mode}"]`)).toHaveCount(1, { timeout: 90000 });
}
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('winterlight.layout.v1') ?? 'null'));

test('le panneau s’ouvre, prend le focus, se ferme avec Échap et rend le focus', async ({ page }) => {
  await open(page, '#audio');
  const button = page.locator('.wl-customize-button');
  await button.focus();
  await button.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Personnaliser cette page' });
  await expect(dialog).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#wl-customize-title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
});

test('masquer un bloc le cache sans le retirer du DOM, et le choix est conservé', async ({ page }) => {
  await open(page, '#audio');
  await page.locator('.wl-customize-button').click();
  const first = page.locator('.wl-block').first();
  const name = (await first.locator('.wl-block-name').innerText()).trim();
  const id = await first.getAttribute('data-block');
  await first.locator('input[data-act="show"]').uncheck();
  const block = page.locator(`#audio [data-wl-block="${id}"]`);
  await expect(block).toHaveCount(1);
  await expect(block).toBeHidden();
  await expect(page.locator('#audio')).toBeVisible();
  expect((await stored(page)).pages.audio.hidden).toEqual([id]);
  await page.reload();
  await expect(page.locator(`#audio [data-wl-block="${id}"]`)).toBeHidden();
  await page.locator('.wl-customize-button').click();
  await page.getByRole('switch', { name: `Afficher : ${name}` }).check();
  await expect(page.locator(`#audio [data-wl-block="${id}"]`)).toBeVisible();
  expect(await stored(page)).toEqual(expect.objectContaining({ pages: {} }));
});

test('les flèches réordonnent les blocs au clavier, le focus reste sur la flèche', async ({ page }) => {
  await open(page, '#audio');
  await page.locator('.wl-customize-button').click();
  const ids = () => page.locator('#audio').evaluate(s => [...s.children].map(c => c.dataset.wlBlock).filter(Boolean));
  const before = await ids();
  const down = page.locator('.wl-block').first().locator('[data-act="down"]');
  await down.focus();
  await page.keyboard.press('Enter');
  const after = await ids();
  expect(after[0]).toBe(before[1]);
  expect(after[1]).toBe(before[0]);
  await expect(page.locator('.wl-block').nth(1).locator('[data-act="down"]')).toBeFocused();
  await page.reload();
  expect(await ids()).toEqual(after);
});

test('densité et couleur d’accent s’appliquent à la page, puis la réinitialisation les retire', async ({ page }) => {
  await open(page, '#audio');
  await page.locator('.wl-customize-button').click();
  await page.getByRole('radio', { name: /Compacte/ }).check({ force: true });
  await page.getByRole('radio', { name: 'Menthe' }).check({ force: true });
  await expect(page.locator('#audio')).toHaveAttribute('data-wl-density', 'compact');
  await expect(page.locator('#audio')).toHaveAttribute('data-wl-accent', '');
  expect(await page.locator('#audio').evaluate(s => s.style.getPropertyValue('--wl-accent'))).toBe('#7fd1a8');
  // Les autres pages ne sont pas touchées.
  await expect(page.locator('#scenes')).not.toHaveAttribute('data-wl-density', /.*/);
  await page.getByRole('button', { name: 'Réinitialiser cette page' }).click();
  await expect(page.locator('#audio')).not.toHaveAttribute('data-wl-density', /.*/);
  await expect(page.locator('#audio')).not.toHaveAttribute('data-wl-accent', /.*/);
  expect(await stored(page)).toEqual(expect.objectContaining({ pages: {} }));
});

test('la page de démarrage épinglée s’ouvre au lancement', async ({ page }) => {
  await open(page, '#audio');
  await page.locator('.wl-customize-button').click();
  await page.getByRole('switch', { name: 'Ouvrir cette page au lancement' }).check();
  expect((await stored(page)).startPage).toBe('audio');
  await page.goto('/#accueil');
  await page.goto('/');
  await expect(page.locator('#audio')).toBeVisible();
  await expect(page.locator('#accueil')).toBeHidden();
});

test('en mode simple, les blocs avancés ne sont pas proposés et restent cachés', async ({ page }) => {
  await open(page, '#rendu', { mode: 'simple' });
  await page.locator('.wl-customize-button').click();
  await expect(page.locator('.wl-block')).toHaveCount(1);
  await expect(page.locator('.wl-block', { hasText: 'Réglages avancés' })).toHaveCount(0);
  await expect(page.locator('#advanced-render')).toBeHidden();
  await page.getByRole('button', { name: 'Terminé' }).click();
  await expect(page.locator('#advanced-render')).toBeHidden();
});

test('une disposition corrompue ou aux identifiants inconnus est ignorée', async ({ page }) => {
  await open(page, '#audio', { layout: '{pas du json' });
  await expect(page.locator('#audio')).toBeVisible();
  await expect(page.locator('#audio .wl-block-hidden')).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('winterlight.layout.v1', JSON.stringify({ pages: { audio: { hidden: ['n-existe-pas'], order: ['fantome'] }, inconnue: { hidden: ['x'] } } })));
  await page.reload();
  await expect(page.locator('#audio .wl-block-hidden')).toHaveCount(0);
});

test('export et import d’un fichier local', async ({ page }, info) => {
  await open(page, '#audio');
  await page.locator('.wl-customize-button').click();
  await page.getByRole('radio', { name: /Aérée/ }).check({ force: true });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter' }).click();
  const file = info.outputPath('disposition.json');
  await (await download).saveAs(file);
  const exported = JSON.parse(await readFile(file, 'utf8'));
  expect(exported.pages.audio.density).toBe('spacious');
  await page.getByRole('button', { name: 'Réinitialiser cette page' }).click();
  await expect(page.locator('#audio')).not.toHaveAttribute('data-wl-density', /.*/);
  await page.locator('input[data-act="file"]').setInputFiles({ name: 'disposition.json', mimeType: 'application/json', buffer: await readFile(file) });
  await expect(page.locator('.wl-status')).toHaveText('Disposition importée.');
  await expect(page.locator('#audio')).toHaveAttribute('data-wl-density', 'spacious');
  await page.locator('input[data-act="file"]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('pas du json') });
  await expect(page.locator('.wl-status')).toContainText('Fichier JSON invalide');
  await expect(page.locator('#audio')).toHaveAttribute('data-wl-density', 'spacious');
});
