import { test as base, expect } from '@playwright/test';

// appReady : interface et écouteurs prêts ; engineReady : aperçu 3D démarré (ou échoué).
// L'application s'initialise de façon asynchrone (attente des textures, construction de la scène 3D) :
// ses écouteurs ne sont posés que quelques secondes après le chargement de la page. Sans cette attente,
// un test qui agit juste après goto() touche des contrôles encore inertes (selectOption sans effet, etc.).
const test = base.extend({
  page: async ({ page }, use) => {
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      // Un test qui demande explicitement waitUntil 'commit' ou 'domcontentloaded' pilote lui-même l'initialisation
      // (ex. : dictionnaire de langue retenu par page.route) : attendre ici l'interface le ferait attendre à jamais.
      if (options?.waitUntil === 'commit' || options?.waitUntil === 'domcontentloaded') return response;
      if (/[?&](wallpaper|screensaver)\b/.test(String(url)) || /editor\.html/.test(String(url))) return response;
      await page.waitForFunction(() => !document.querySelector('#app') || document.documentElement.dataset.appReady === 'true' && document.documentElement.dataset.engineReady === 'true', null, { timeout: 90000 });
      return response;
    };
    const reload = page.reload.bind(page);
    page.reload = async options => {
      const response = await reload(options);
      await page.waitForFunction(() => !document.querySelector('#app') || (document.documentElement.dataset.appReady === 'true' && document.documentElement.dataset.engineReady === 'true') || /[?&](wallpaper|screensaver)\b/.test(location.search), null, { timeout: 90000 });
      return response;
    };
    await use(page);
  }
});

export { test, expect };
