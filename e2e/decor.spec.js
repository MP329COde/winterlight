import { test, expect } from './fixtures.js';

// Page « Décor » : tracer une guirlande dans l'aperçu, la styler, ajouter et retirer un élément, tout rétablir.
const settings = { renderMode: 'realtime', uiMode: 'advanced', language: 'fr', onboarded: true, textureQuality: 'low', treeQuality: 'low', scale: .5, bloom: false };
const SHOTS = process.env.DECOR_SHOTS;

test('les guirlandes et les éléments se personnalisent dans l’application, sans éditeur', async ({ page }) => {
  test.setTimeout(300000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (!SHOTS) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(value => { if (!localStorage.getItem('winterlight.settings.v1')) localStorage.setItem('winterlight.settings.v1', JSON.stringify(value)); }, settings);
  await page.setViewportSize({ width: 1500, height: 950 });
  await page.goto('/#decor');
  await expect(page.locator('html')).toHaveAttribute('data-engine-ready', 'true', { timeout: 200000 });
  // Dès l'ouverture, sans aucune saisie : ce qui dépend de la scène 3D est affiché.
  await expect(page.locator('[data-dress]')).toBeVisible();
  await expect(page.locator('.decor-toolbar [data-mantel]')).toBeVisible();
  const custom = () => page.evaluate(() => JSON.parse(localStorage.getItem('winterlight.settings.v1')).sceneCustom?.fireplace ?? {});

  await page.locator('[data-decor-preset]').selectOption('tradition');
  await page.locator('[data-draw]').click();
  const box = await page.locator('#scene').boundingBox();
  for (const [u, v] of [[.15, .68], [.45, .8], [.75, .68]]) await page.mouse.click(box.x + box.width * u, box.y + box.height * v);
  await page.locator('[data-done]').click();
  await expect.poll(async () => (await custom()).added?.[0]?.params.points.length).toBe(3);
  expect((await custom()).added[0].params.decor).toContain('baubles');

  await page.locator('[data-preset="eucalyptus"]').click();
  await expect.poll(async () => (await custom()).added[0].params.foliage).toBe('eucalyptus');
  await page.locator('[data-decor-editor] [data-item="bows"]').check();
  await expect.poll(async () => (await custom()).added[0].params.decor).toContain('bows');
  if (SHOTS) { await page.waitForTimeout(8000); await page.screenshot({ path: `${SHOTS}/decor.png` }); }

  await page.locator('[data-decor-type]').selectOption('snowman');
  await page.locator('[data-add]').click();
  await page.mouse.click(box.x + box.width * .75, box.y + box.height * .85);
  await expect.poll(async () => (await custom()).added?.length).toBe(2);
  await page.locator('[data-remove]').click();
  await expect.poll(async () => (await custom()).added?.length).toBe(1);

  // Objet du décor : choisi dans l'aperçu, il se recolore.
  await page.locator('[data-pick]').click();
  await page.mouse.click(box.x + box.width * .08, box.y + box.height * .4);
  await expect.poll(async () => Object.keys((await custom()).objects ?? {}).length).toBe(1);

  // La guirlande de cheminée est remplacée par une guirlande réglable.
  await page.locator('.decor-toolbar [data-mantel]').click();
  await expect.poll(async () => (await custom()).objects?.garland?.hidden).toBe(true);
  if (SHOTS) { await page.waitForTimeout(8000); await page.screenshot({ path: `${SHOTS}/mantel.png` }); }

  // Objet du décor : sans texture, matière, taille et place.
  const object = page.locator('[data-object]').filter({ hasNot: page.locator('[data-object-hidden]:checked') }).first();
  await object.locator('summary').click();
  await object.locator('[data-object-plain]').check();
  await object.locator('[data-object-look="scale"]').fill('1.5');
  await object.locator('[data-object-axis="0"]').fill('0.4');
  await expect.poll(async () => Object.values((await custom()).objects).find(item => item.plain)).toMatchObject({ plain: true, scale: 1.5, offset: [.4, 0, 0] });
  await expect(object.locator('details')).toHaveAttribute('open', '');

  // Le sapin reçoit une guirlande en spirale du même moteur ; ses ampoules d'origine s'éteignent.
  await page.locator('[data-dress]').click();
  await expect.poll(async () => (await custom()).added?.at(-1).params.points.length).toBe(64);
  await page.locator('[data-tree-lights]').uncheck();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('winterlight.settings.v1')).treeLights)).toBe(false);
  if (SHOTS) { await page.waitForTimeout(12000); await page.screenshot({ path: `${SHOTS}/tree.png` }); }

  await page.locator('[data-reset-scene]').click();
  await expect.poll(async () => JSON.stringify(await custom())).toBe('{}');
  await expect(page.locator('[data-tree-lights]')).toBeChecked();
  expect(errors).toEqual([]);
});
