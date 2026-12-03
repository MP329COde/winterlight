import { test, expect } from '@playwright/test';
import { showAllPages } from './all-pages.js';

test.beforeEach(async ({ page }) => {
  await showAllPages(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('winterlight.settings.v1',
    JSON.stringify({ renderMode: 'realtime', uiMode: 'advanced', language: 'fr', onboarded: true, textureQuality: 'low', treeQuality: 'low', fireQuality: 'low', scale: .5, bloom: false, shadows: false })));
});

test('les seize compositions rendent leurs éléments sans erreurs de shader ni fond photographique', async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  const rendered = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const { referenceScenes } = await import('/src/reference-scenes.js');
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:96px;height:64px';
    document.body.append(canvas);
    const settings = { ...defaults, scene: 'photo', treeQuality: 'low', textureQuality: 'low', fireQuality: 'low',
      scale: .5, shadows: false, bloom: false, ao: false, antialias: 'off' };
    const failures = [], results = [];
    const engine = new Engine(canvas, settings, message => failures.push(message));
    engine.setRunning(false);
    try {
      for (let photoIndex = 0; photoIndex < referenceScenes.length; photoIndex++) {
        engine.apply({ ...settings, photoIndex, skyMood: referenceScenes[photoIndex].mood });
        engine.render();
        let count = 0;
        engine.reference.root.traverseVisible(object => { if (object.isMesh) count++; });
        results.push({ kind: engine.reference.root.name, meshes: count, image: !!engine.scene.background?.isTexture,
          fire: !!engine.fire?.visible, simulation: !!engine.fireSimulation });
      }
    } finally {
      engine.dispose();
      canvas.remove();
    }
    return { results, failures };
  });
  expect(rendered.failures).toEqual([]);
  expect(rendered.results).toHaveLength(16);
  expect(new Set(rendered.results.map(result => result.kind)).size).toBe(16);
  expect(rendered.results.every(result => result.meshes > 0 && !result.image)).toBe(true);
  expect(rendered.results[11].fire).toBe(false);
  expect(rendered.results[11].simulation).toBe(false);
  expect(errors).toEqual([]);
});

test('la neige suit la lumière, les guirlandes fixes restent stables et les ombres sont réactualisées', async ({ page }) => {
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:96px;height:64px';
    document.body.append(canvas);
    const settings = { ...defaults, treeQuality: 'low', textureQuality: 'low', fireQuality: 'low',
      scale: .5, bloom: false, ao: false, antialias: 'off', shadows: true, shadowQuality: 'low', lightAnimation: 'steady' };
    const engine = new Engine(canvas, settings, () => {});
    engine.setRunning(false);
    try {
      engine.render();
      const initial = [...engine.roomDetails.garlandBulbs.instanceColor.array];
      for (let i = 1; i < 6; i++) {
        engine.time = i * .02;
        engine.animateFireplace(.02);
        engine.render();
      }
      const fixed = initial.every((value, i) => value === engine.roomDetails.garlandBulbs.instanceColor.array[i]);
      const cachedShadows = !engine.renderer.shadowMap.autoUpdate;
      engine.apply({ ...settings, scene: 'forest', moonLight: 0, wind: 0 });
      const darkness = engine.snow.material.uniforms.snowLight.value;
      const dark = darkness.r + darkness.g + darkness.b;
      engine.apply({ ...settings, scene: 'forest', moonLight: 2, wind: 1 });
      const light = engine.snow.material.uniforms.snowLight.value;
      const bright = light.r + light.g + light.b;
      const movingShadows = engine.renderer.shadowMap.autoUpdate;
      engine.render();
      const beforeRefresh = engine.renderer.info.render.frame;
      engine.apply({ ...settings, scene: 'forest', moonLight: 2, wind: 0 });
      const refreshed = engine.renderer.info.render.frame > beforeRefresh && !!engine.moon.shadow.map &&
        !engine.renderer.shadowMap.autoUpdate && !engine.renderer.shadowMap.needsUpdate;
      return { fixed, cachedShadows, movingShadows, dark, bright, refreshed };
    } finally {
      engine.dispose();
      canvas.remove();
    }
  });
  expect(result.fixed).toBe(true);
  expect(result.cachedShadows).toBe(true);
  expect(result.movingShadows).toBe(true);
  expect(result.bright).toBeGreaterThan(result.dark);
  expect(result.refreshed).toBe(true);
  expect(errors).toEqual([]);
});
