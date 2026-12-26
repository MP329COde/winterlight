import { test, expect } from './fixtures.js';

// Studio de lumière : ambiances, réglage par famille, lampe posée d'un clic, annulation.
const light = { renderMode: 'realtime', uiMode: 'simple', language: 'fr', onboarded: true, pinPreview: true, profile: 'minimal', fps: 10, scale: .35, maxPixels: .5,
  particles: 0, shadows: false, fireQuality: 'low', treeQuality: 'low', bloom: false, ao: false, antialias: 'off', shadowQuality: 'low', textureQuality: 'low' };
const rigOf = page => page.evaluate(() => JSON.parse(localStorage.getItem('winterlight.settings.v1')).lightRig ?? {});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(settings => {
    if (!localStorage.getItem('winterlight.settings.v1')) localStorage.setItem('winterlight.settings.v1', JSON.stringify(settings));
  }, light);
  await page.goto('/#eclairage');
  await expect(page.locator('html[data-engine-ready]')).toBeAttached({ timeout: 60_000 });
});

test('une ambiance s’applique, se règle par famille puis s’annule', async ({ page }) => {
  await expect(page.locator('[data-light-scene=origin]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-light-scene=moonlit]').click();
  await expect(page.locator('[data-light-scene=moonlit]')).toHaveAttribute('aria-pressed', 'true');
  expect((await rigOf(page)).groups.lamps.power).toBe(0);
  await page.locator('[data-light-group=fire] summary').click();
  await page.locator('[data-light-group=fire] [data-key=power]').fill('2');
  await expect.poll(async () => (await rigOf(page)).groups.fire.power).toBe(2);
  await expect(page.locator('[data-light-scene=moonlit]')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#eclairage [data-history=undo]').click();
  await page.locator('[data-light-scene=origin]').click();
  await expect.poll(() => rigOf(page)).toEqual({});
});

test('une lampe se pose dans l’aperçu, se règle, puis se retire', async ({ page }) => {
  await page.locator('[data-place-lamp]').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#preview')).not.toHaveAttribute('data-placing', '');
  await page.locator('[data-place-lamp]').click();
  const box = await page.locator('#scene').boundingBox();
  await page.mouse.click(box.x + box.width * .2, box.y + box.height * .6);
  await expect(page.locator('[data-lamp="0"]')).toBeVisible();
  await page.locator('[data-lamp-key=look]').selectOption('star');
  await expect.poll(async () => (await rigOf(page)).lamps.fireplace[0].look).toBe('star');
  await page.locator('[data-remove-lamp]').click();
  await expect.poll(() => rigOf(page)).toEqual({});
});
