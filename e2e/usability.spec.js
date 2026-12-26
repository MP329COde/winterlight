import { test, expect } from './fixtures.js';
import { showAllPages } from './all-pages.js';

test.beforeEach(async ({ page }) => {
  await showAllPages(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    if (!localStorage.getItem('winterlight.settings.v1')) {
      localStorage.setItem('winterlight.settings.v1', JSON.stringify({
        renderMode: 'realtime', language: 'fr', onboarded: true, profile: 'minimal', uiMode: 'advanced',
        fps: 10, scale: .35, maxPixels: .5, particles: 0,
        shadows: false, fireQuality: 'low', treeQuality: 'low',
        bloom: false, ao: false, antialias: 'off',
        shadowQuality: 'low', textureQuality: 'low',
        fire: false, smoke: false, embers: false
      }));
    }
  });
});

test('les réglages rapides proposent les cinq ambiances et les seize décors nommés', async ({ page }) => {
  // Enchaîne de nombreuses reconstructions de scène (shaders compilés sous SwiftShader).
  test.setTimeout(240000);
  await page.goto('/');
  const quick = page.locator('#quick-scene');
  // 5 ambiances + 16 décors de référence + les fonds personnalisés livrés avec l'application (content/scenes).
  // Les brouillons (fond vide sans élément) restent dans l'éditeur, hors de la galerie.
  const custom = await page.evaluate(async () => (await import('/src/scene-registry.js')).customScenes().filter(data => data.base !== 'empty' || data.elements.length).length);
  expect(custom).toBeGreaterThan(0);
  await expect(quick.locator('option')).toHaveCount(21 + custom);
  const recipes = await page.evaluate(async () => {
    const { referenceScenes } = await import('/src/reference-scenes.js');
    return referenceScenes.map(({ name, mood }) => ({ name, mood }));
  });
  await expect(quick.locator('optgroup').nth(1).locator('option')).toHaveText(recipes.map(recipe => recipe.name));
  for (const scene of ['forest', 'tree', 'night', 'cabin', 'fireplace']) {
    await quick.selectOption(scene);
    await expect(page.locator(`[data-scene="${scene}"]`)).toHaveAttribute('aria-pressed', 'true');
  }
  for (const index of [0, 9, 15]) {
    await quick.selectOption(`photo:${index}`);
    await expect(page.locator('#photoIndex')).toHaveValue(String(index));
    await expect(page.locator('#scene-title')).toHaveText(recipes[index].name);
    await expect(page.locator('#skyMood')).toHaveValue(recipes[index].mood);
    await expect.poll(() => page.evaluate(() => {
      const settings = JSON.parse(localStorage.getItem('winterlight.settings.v1'));
      return { scene: settings.scene, photoIndex: settings.photoIndex, mood: settings.skyMood };
    })).toEqual({ scene: 'photo', photoIndex: index, mood: recipes[index].mood });
  }
  await page.locator('#previous-scene').click();
  await expect(quick).toHaveValue('fireplace');
  await page.locator('[data-scene="photo"]').click();
  await expect(quick).toHaveValue('photo:15');
  await page.locator('#photoIndex').selectOption('9');
  await expect(quick).toHaveValue('photo:9');
  await page.reload();
  await expect(quick).toHaveValue('photo:9');
  await expect(page.locator('#photoIndex')).toHaveValue('9');
  await expect(page.locator('#skyMood')).toHaveValue('dusk');
  await expect(page.locator('#error')).toBeHidden();
});

test('ambiances et qualité restent synchronisées, personnalisables et persistantes', async ({ page }) => {
  await page.goto('/');
  await page.locator('#quick-look').selectOption('cozy');
  await expect(page.locator('#look')).toHaveValue('cozy');
  await expect(page.locator('#colorTemperature')).toHaveValue('0.35');
  await page.locator('#quick-profile').selectOption('economy');
  await expect(page.locator('#profile')).toHaveValue('economy');
  await expect(page.locator('#fps')).toHaveValue('15');
  await page.locator('#advanced-render summary').click();
  await page.locator('#look').selectOption('frost');
  await expect(page.locator('#quick-look')).toHaveValue('frost');
  await page.locator('#exposure').fill('1.4');
  await expect(page.locator('#quick-look')).toHaveValue('custom');
  await page.locator('#quick-look').selectOption('custom');
  await expect(page.locator('#exposure')).toHaveValue('1.4');
  await page.locator('#profile').selectOption('minimal');
  await expect(page.locator('#quick-profile')).toHaveValue('minimal');
  await page.locator('#fps').fill('12');
  await expect(page.locator('#quick-profile')).toHaveValue('custom');
  await page.locator('#quick-profile').selectOption('custom');
  await expect(page.locator('#fps')).toHaveValue('12');
  await page.reload();
  await expect(page.locator('#quick-look')).toHaveValue('custom');
  await expect(page.locator('#quick-profile')).toHaveValue('custom');
  await expect(page.locator('#exposure')).toHaveValue('1.4');
  await expect(page.locator('#fps')).toHaveValue('12');
  await page.locator('#advanced-render summary').click();
  await page.locator('#reset-render').click();
  await expect(page.locator('#quick-look')).toHaveValue('natural');
  await expect(page.locator('#error')).toBeHidden();
});

test('les réglages techniques sont repliés et accessibles au clavier', async ({ page }) => {
  await page.goto('/');
  const details = page.locator('#advanced-render');
  await expect(details).not.toHaveAttribute('open');
  await expect(page.locator('#toneMapping')).toBeHidden();
  await details.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#toneMapping')).toBeVisible();
  await expect(page.locator('#textureQuality')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#toneMapping')).toBeHidden();
  await expect(page.locator('#quick-look')).toBeVisible();
});

test('la disposition étroite ne déborde pas et les choix sont près de l’aperçu', async ({ page }) => {
  // Ici la mise en page réelle (une page à la fois) fait l'objet du test.
  await page.addInitScript(() => { window.__singlePage = true; });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  for (const id of ['quick-scene', 'quick-look', 'quick-profile']) {
    const control = page.locator(`#${id}`);
    // Sur téléphone, l'aperçu occupe volontairement 64 % de la hauteur (mobile.css) : les choix sont
    // juste en dessous (moins de 400 px sous l'aperçu), atteignables d'un seul geste.
    await expect(control).toBeAttached({ timeout: 120000 });
    await page.locator('#preview').waitFor({ timeout: 120000 });
    const gap = await page.evaluate(id => document.getElementById(id).getBoundingClientRect().top - document.getElementById('preview').getBoundingClientRect().bottom, id);
    expect(gap).toBeLessThan(400);
    await expect(control).toHaveAccessibleName(/Choisir/);
  }
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth
    )).toBe(true);
    // Le rendu détaillé est sur sa propre page (une page par entrée du menu) : on l'ouvre par son ancre.
    await page.evaluate(() => { location.hash = '#rendu'; });
    await page.locator('#advanced-render summary').click();
    await expect.poll(() => page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth
    )).toBe(true);
    await page.locator('#advanced-render summary').click();
    await page.evaluate(() => { location.hash = '#accueil'; });
  }
});

test('le plein écran gère le refus, la sortie et le retour du focus', async ({ page }) => {
  await page.addInitScript(() => {
    let active = null;
    Object.defineProperty(document, 'fullscreenEnabled', { get: () => true, configurable: true });
    Object.defineProperty(document, 'fullscreenElement', { get: () => active, configurable: true });
    Element.prototype.requestFullscreen = async function () {
      if (!window.allowFullscreen) throw new Error('Refus simulé');
      active = this;
      document.dispatchEvent(new Event('fullscreenchange'));
    };
    document.exitFullscreen = async () => {
      active = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    };
  });
  await page.goto('/');
  const button = page.locator('#fullscreen-preview');
  await button.click();
  await expect(page.locator('#fullscreen-status')).toContainText('Le plein écran est indisponible');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => { window.allowFullscreen = true; });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(button).toHaveAccessibleName('Quitter le plein écran');
  await page.keyboard.press('Escape');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(button).toBeFocused();
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#fullscreen-status')).toBeEmpty();
  await expect(page.locator('#wallpaper')).toBeHidden();
  await expect(page.locator('#error')).toBeHidden();
});

test('le plein écran reste masqué quand le navigateur ne le permet pas', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(document, 'fullscreenEnabled', { get: () => false, configurable: true });
  });
  await page.goto('/');
  await expect(page.locator('#fullscreen-preview')).toBeHidden();
  await expect(page.locator('#quick-scene')).toBeVisible();
  await expect(page.locator('#wallpaper')).toBeHidden();
});

test('la chambre sans cheminée masque seulement les commandes du foyer', async ({ page }) => {
  await page.goto('/');
  await page.locator('#quick-scene').selectOption('photo:11');
  const fireControls = page.locator('[data-fire-only]');
  for (let i = 0; i < await fireControls.count(); i++) await expect(fireControls.nth(i)).toBeHidden();
  await page.locator('.decor-gallery > summary').click();
  for (const key of ['hearthModel', 'candleModel', 'logModel', 'garlandModel', 'flameModel']) {
    await expect(page.locator(`#${key}`)).toBeHidden();
  }
  await expect(page.locator('#basketModel')).toBeVisible();
  await expect(page.locator('#basketModel')).toBeEnabled();
  await expect(page.locator('#cabinLight')).toBeVisible();
  await expect(page.locator('#cabinLight')).toBeEnabled();
  await expect(page.locator('#treeModel')).toBeVisible();
  await page.locator('#quick-scene').selectOption('photo:7');
  for (const key of ['hearthModel', 'candleModel', 'logModel', 'garlandModel', 'flameModel']) {
    await expect(page.locator(`#${key}`)).toBeVisible();
  }
  await expect(page.locator('#fire')).toBeVisible();
  await expect(page.locator('#fire')).not.toBeChecked();
  await expect(page.locator('#hearthModel')).toHaveValue('granite');
  await expect(page.locator('#error')).toBeHidden();
});

test('le chargement de langue ne publie pas une interface sans listeners', async ({ page }) => {
  await page.addInitScript(() => {
    const settings = JSON.parse(localStorage.getItem('winterlight.settings.v1'));
    localStorage.setItem('winterlight.settings.v1', JSON.stringify({ ...settings, language: 'en' }));
  });
  let dictionaryRequested;
  const requested = new Promise(resolve => { dictionaryRequested = resolve; });
  let releaseDictionary;
  const dictionaryReady = new Promise(resolve => { releaseDictionary = resolve; });
  await page.route('**/src/locales/en.json*', async route => {
    dictionaryRequested();
    await dictionaryReady;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await requested;
  try {
    await expect(page.locator('#scene')).toHaveCount(0);
    await expect(page.locator('#filter-favorites')).toHaveCount(0);
  } finally {
    releaseDictionary();
  }
  await expect(page.locator('#scene')).toBeVisible();
  // goto() ne l'a pas attendue (waitUntil explicite) : on attend ici que l'interface ait posé ses écouteurs.
  await page.waitForFunction(() => document.documentElement.dataset.appReady === 'true', null, { timeout: 90000 });
  await page.evaluate(() => { window.initialPreviewCanvas = document.getElementById('scene'); });
  await page.locator('#filter-favorites').click();
  await expect(page.locator('#favorites-empty')).toBeVisible();
  await page.locator('#language').selectOption('fr');
  await expect(page.locator('#filter-favorites')).toHaveText('Afficher toutes les scènes');
  await page.locator('#quick-scene').selectOption('forest');
  await expect(page.locator('#summary-scene')).toHaveText('Forêt enchantée');
  await page.locator('#scene').screenshot();
  expect(await page.evaluate(() =>
    window.initialPreviewCanvas === document.getElementById('scene') && window.initialPreviewCanvas.isConnected
  )).toBe(true);
});

test('retirer le dernier favori après rechargement affiche l’état vide et restaure le focus', async ({ page }) => {
  await page.goto('/');
  await page.locator('#filter-favorites').click();
  await expect(page.locator('#favorites-empty')).toBeVisible();
  await page.locator('#filter-favorites').click();
  await page.locator('[data-favorite="forest"]').click();
  await expect(page.locator('[data-favorite="forest"]')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('[data-favorite="forest"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#filter-favorites').click();
  await page.locator('[data-favorite="forest"]').click();
  await expect(page.locator('#favorites-empty')).toBeVisible();
  await expect(page.locator('#filter-favorites')).toBeFocused();
  await expect(page.locator('[data-scene-card="forest"]')).toBeHidden();
  await expect(page.locator('#summary-scene')).toHaveText('Cheminée d’hiver');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('winterlight.settings.v1')).favorites)).toEqual([]);
});
