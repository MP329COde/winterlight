import { test, expect } from '@playwright/test';
import { showAllPages } from './all-pages.js';

test('changer de cheminée ou la retirer conserve les autres modèles et les décors 3D restent réglables', async ({ page }) => {
  // Enchaîne de nombreuses reconstructions de scène (shaders compilés sous SwiftShader).
  test.setTimeout(240000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await showAllPages(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    if (!localStorage.getItem('winterlight.settings.v1')) localStorage.setItem('winterlight.settings.v1',
      JSON.stringify({ renderMode: 'realtime', uiMode: 'advanced', language: 'fr', onboarded: true, textureQuality: 'low', treeQuality: 'low', scale: .5, bloom: false }));
  });
  await page.goto('/');
  await page.locator('.decor-gallery > summary').click();
  await page.locator('.decor-gallery .tree-gallery summary').click();
  await page.locator('[data-hearth="oak"]').click();
  await expect(page.locator('#hearthModel')).toHaveValue('oak');
  await page.locator('#basketModel').selectOption('iron');
  const before = await page.locator('#scene').screenshot();
  await page.locator('#hearthModel').selectOption('none');
  expect((await page.locator('#scene').screenshot()).equals(before)).toBe(false);
  await expect(page.locator('#fire')).toBeDisabled();
  await expect(page.locator('#fire')).toBeChecked();
  await expect(page.locator('#basketModel')).toBeEnabled();
  await page.reload();
  await expect(page.locator('#hearthModel')).toHaveValue('none');
  await expect(page.locator('#basketModel')).toHaveValue('iron');
  await page.locator('.decor-gallery > summary').click();
  await page.locator('#hearthModel').selectOption('walnut');
  await expect(page.locator('#fire')).toBeEnabled();
  await page.locator('[data-scene="night"]').click();
  await expect(page.locator('#rockModel')).toBeVisible();
  await expect(page.locator('#hearthModel')).toBeHidden();
  await page.locator('#ridgeModel').selectOption('none');
  await page.locator('[data-scene="photo"]').click();
  await expect(page.locator('.decor-gallery')).toBeVisible();
  await expect(page.locator('#landscapeTrees')).toBeVisible();
  await expect(page.locator('#photoIndex')).toBeVisible();
  await expect(page.locator('#error')).toBeHidden();
  expect(errors).toEqual([]);
});
