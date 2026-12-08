import { test as base, expect } from '@playwright/test';

// L'application s'initialise de façon asynchrone (attente des textures, construction de la scène 3D) :
// ses écouteurs ne sont posés que quelques secondes après le chargement de la page. Sans cette attente,
// un test qui agit juste après goto() touche des contrôles encore inertes (selectOption sans effet, etc.).
const test = base.extend({
  page: async ({ page }, use) => {
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      if (/[?&](wallpaper|screensaver)\b/.test(String(url)) || /editor\.html/.test(String(url))) return response;
      await page.waitForFunction(() => !document.querySelector('#app') || document.documentElement.dataset.appReady === 'true', null, { timeout: 90000 });
      return response;
    };
    const reload = page.reload.bind(page);
    page.reload = async options => {
      const response = await reload(options);
      await page.waitForFunction(() => !document.querySelector('#app') || document.documentElement.dataset.appReady === 'true' || /[?&](wallpaper|screensaver)\b/.test(location.search), null, { timeout: 90000 });
      return response;
    };
    await use(page);
  }
});

export { test, expect };
