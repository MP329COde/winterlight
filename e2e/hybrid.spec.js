import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';

// Photoréalisme + temps réel : la boucle précalculée reste jouée, les prénoms des cadeaux et la photo du
// cadre sont dessinés par-dessus en temps réel. Nécessite les boucles du dossier baked/.
const base = { renderMode: 'photographic', scene: 'tree', language: 'fr', onboarded: true };

// Le champ est replié en mode Simple : la saisie passe par la page, comme le ferait un clavier.
const setNames = (page, value) => page.evaluate(text => { const input = document.getElementById('giftName'); input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); }, value);

// Boucles absentes (CI : elles viennent du précalcul) : le test n'a pas d'objet.
test.skip(!existsSync(new URL('../baked/index.json', import.meta.url)), 'dossier baked/ absent');

test('le prénom d’un cadeau s’affiche par-dessus la boucle précalculée, sans la quitter', async ({ page }) => {
  test.setTimeout(420000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(settings => localStorage.setItem('winterlight.settings.v1', JSON.stringify(settings)), base);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const status = page.locator('#photo-status');
  await expect(status).toContainText('Boucle photographique', { timeout: 240000 });
  await expect(page.locator('#load-card')).toBeHidden();
  const before = await page.locator('#scene').screenshot();
  await setNames(page, 'Léa, Tom');
  await expect(status).toContainText('éléments personnalisés', { timeout: 60000 });
  await page.waitForTimeout(1500);
  const after = await page.locator('#scene').screenshot();
  expect(after.equals(before)).toBe(false);
  await setNames(page, '');
  await expect(status).toContainText('Boucle photographique');
  expect(errors).toEqual([]);
});
