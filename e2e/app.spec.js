import { test, expect } from './fixtures.js';
import { showAllPages } from './all-pages.js';

test.beforeEach(async ({ page }) => {
  await showAllPages(page);
  // Sans animation, le rendu logiciel ne sature plus le fil principal (les vérifications de Playwright n'aboutissaient pas) ;
  // les tests qui ont besoin du mouvement le réactivent explicitement.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    let settings = {};
    try { settings = JSON.parse(localStorage.getItem('winterlight.settings.v1')) ?? {}; } catch {}
    // Mode Avancé par défaut : ces tests couvrent les réglages du rendu et des performances (masqués en Simple).
    localStorage.setItem('winterlight.settings.v1', JSON.stringify({ renderMode: 'realtime', uiMode: 'advanced', ...settings, language: 'fr', onboarded: true }));
  });
});

// Rendu allégé : sous SwiftShader, le rendu photoréaliste complet affame les captures d'écran de Playwright
// (attente de stabilité de l'élément) et fait dépasser le délai des tests qui enchaînent plusieurs scènes. Les réglages sont lus depuis le stockage local.
async function lightRendering(page) {
  await page.addInitScript(() => {
    let settings = {};
    try { settings = JSON.parse(localStorage.getItem('winterlight.settings.v1')) ?? {}; } catch {}
    localStorage.setItem('winterlight.settings.v1', JSON.stringify({ ...settings,
      textureQuality: 'low', treeQuality: 'low', scale: .5, bloom: false, shadows: false, ao: false, dof: false }));
  });
}

test('les profils réduisent le rendu et les choix persistent', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/#performances');
  await expect(page.locator('#error')).toBeHidden();
  await page.locator('#profile').selectOption('high');
  const high = await page.locator('#scene').evaluate(canvas => canvas.width);
  await page.locator('#profile').selectOption('economy');
  await expect(page.locator('#fps-value')).toHaveText('15 i/s');
  await expect(page.locator('#particles-value')).toHaveText('40');
  await expect(page.locator('#fireQuality')).toHaveValue('low');
  const economy = await page.locator('#scene').evaluate(canvas => canvas.width);
  expect(economy).toBeLessThan(high);
  await page.locator('#fps').fill('20');
  await expect(page.locator('#profile')).toHaveValue('custom');
  await page.locator('#snow').uncheck();
  await page.locator('#candles').uncheck();
  await page.locator('#lights').uncheck();
  await page.locator('#cameraAngle').fill('15');
  await page.locator('#fireStrength').fill('0.5');
  await page.locator('#automatic').check();
  await page.locator('[data-theme-choice="snowlight"]').click();
  // Le mouvement réduit (beforeEach) démarre l'aperçu en pause : le clic le relance.
  await expect(page.locator('#pause')).toHaveText('Reprendre l’aperçu');
  await page.locator('#pause').click();
  await expect(page.locator('#pause')).toHaveText('Mettre l’aperçu en pause');
  await page.reload();
  await expect(page.locator('#fps')).toHaveValue('20');
  await expect(page.locator('#snow')).not.toBeChecked();
  await expect(page.locator('#candles')).not.toBeChecked();
  await expect(page.locator('#lights')).not.toBeChecked();
  await expect(page.locator('#cameraAngle')).toHaveValue('15');
  await expect(page.locator('#fireStrength')).toHaveValue('0.5');
  await expect(page.locator('#automatic')).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'snowlight');
  expect(errors).toEqual([]);
});

test('la réduction des animations démarre le rendu en pause', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('#pause')).toHaveText('Reprendre l’aperçu');
  await expect(page.locator('#error')).toBeHidden();
  const withFire = await page.locator('#scene').screenshot();
  await page.locator('#fire').uncheck();
  // L'image fixe est redessinée après la compilation des shaders, faite en tâche de fond.
  await expect.poll(async () => withFire.equals(await page.locator('#scene').screenshot())).toBe(false);
  const beforeCamera = await page.locator('#scene').screenshot();
  await page.locator('#cameraAngle').fill('15');
  expect(beforeCamera.equals(await page.locator('#scene').screenshot())).toBe(false);
  const withCandles = await page.locator('#scene').screenshot();
  await page.locator('#candles').uncheck();
  expect(withCandles.equals(await page.locator('#scene').screenshot())).toBe(false);
});

test('le feu volumétrique est rendu et peut être désactivé', async ({ page }) => {
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await lightRendering(page);
  await page.goto('/#personnalisation');
  await page.waitForTimeout(500);
  await page.locator('#pause').click();
  const fire = await page.locator('#scene').screenshot();
  await page.locator('#fire').uncheck();
  const noFire = await page.locator('#scene').screenshot();
  expect(fire.equals(noFire)).toBe(false);
  await page.locator('#fireQuality').selectOption('low');
  await expect(page.locator('#profile')).toHaveValue('custom');
  expect(errors).toEqual([]);
});

test('le budget de flocons réduit les tampons du moteur', async ({ page }) => {
  await page.goto('/');
  const sizes = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100px;height:100px';
    document.body.append(canvas);
    const engine = new Engine(canvas, { ...defaults, particles: 400 }, () => {});
    const full = engine.snowGeometry.attributes.position.array.byteLength;
    let disposed = false;
    engine.snowGeometry.addEventListener('dispose', () => { disposed = true; });
    engine.apply({ ...defaults, particles: 40 });
    const reduced = engine.snowGeometry.attributes.position.array.byteLength;
    engine.apply({ ...defaults, particles: 40, snow: false });
    const disabled = engine.snowGeometry.attributes.position.array.byteLength;
    let instanceCount = 0, instanceDisposals = 0;
    engine.scene.traverse(object => {
      if (object.isInstancedMesh) {
        instanceCount++;
        object.addEventListener('dispose', () => { instanceDisposals++; });
      }
    });
    engine.dispose();
    canvas.remove();
    return { full, reduced, disabled, disposed, instanceCount, instanceDisposals };
  });

  expect(sizes.reduced).toBe(sizes.full / 10);
  expect(sizes.disabled).toBe(0);
  expect(sizes.disposed).toBe(true);
  expect(sizes.instanceCount).toBeGreaterThan(0);
  expect(sizes.instanceDisposals).toBe(sizes.instanceCount);
});

test('la neige dans la forêt a des tailles et profondeurs variables et se désactive', async ({ page }) => {
    const errors = [];
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.locator('[data-scene="forest"]').click();
    const withSnow = await page.locator('#scene').screenshot();
    await page.locator('#snow').uncheck();
    expect((await page.locator('#scene').screenshot()).equals(withSnow)).toBe(false);
    const result = await page.evaluate(async () => {
      const { Engine } = await import('/src/engine.js');
      const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'width:100px;height:100px';
      document.body.append(canvas);
      const engine = new Engine(canvas, { ...defaults, scene: 'forest' }, () => {});
      engine.setRunning(false);
      const sizes = engine.snowGeometry.attributes.flakeSize.array;
      const positions = engine.snowGeometry.attributes.position.array;
      const distinctSizes = new Set(sizes).size;
      const depthRange = Math.max(...positions.filter((_, i) => i%3 === 2)) - Math.min(...positions.filter((_, i) => i%3 === 2));
      const viewportHeight = engine.snow.material.uniforms.viewportHeight.value;
      engine.apply({ ...defaults, scene: 'forest', snow: false });
      const bytes = engine.snowGeometry.attributes.flakeSize.array.byteLength;
      engine.dispose();
      canvas.remove();
      return { distinctSizes, depthRange, viewportHeight, bytes };
    });
    expect(result.distinctSizes).toBeGreaterThan(1);
    expect(result.depthRange).toBeGreaterThan(10);
    expect(result.viewportHeight).toBeGreaterThan(1);
    expect(result.bytes).toBe(0);
    expect(errors).toEqual([]);
});

test('le champ GPU du feu évolue, change de résolution et est libéré', async ({ page }) => {
    const errors = [];
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto('/');
    const result = await page.evaluate(async () => {
      const { Engine } = await import('/src/engine.js');
      const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'width:100px;height:100px';
      document.body.append(canvas);
      const engine = new Engine(canvas, { ...defaults, fireQuality: 'low' }, () => {});
      engine.setRunning(false);
      // Le champ du feu est en demi-flottants quand le GPU le permet : on relit en octets 0–255.
      const readField = (renderer, target, size) => {
        const bytes = new Uint8Array(size*size*4);
        if (target.texture.type === 1016) {
          const half = new Uint16Array(size*size*4);
          renderer.readRenderTargetPixels(target, 0, 0, size, size, half);
          for (let i = 0; i < half.length; i++) {
            const h = half[i], e = (h >> 10) & 31, m = h & 1023;
            const value = (e === 0 ? m / 1024 * 2 ** -14 : e === 31 ? 65504 : (1 + m / 1024) * 2 ** (e - 15)) * (h & 32768 ? -1 : 1);
            bytes[i] = Math.max(0, Math.min(255, Math.round(value * 255)));
          }
        } else renderer.readRenderTargetPixels(target, 0, 0, size, size, bytes);
        return bytes;
      };
      const simulation = engine.fireSimulation;
      const size = simulation.targets[simulation.index].width;
      const before = readField(engine.renderer, simulation.targets[simulation.index], size);
      for (let i=0; i<10; i++) simulation.step(.05, i*.05, 1);
      const after = readField(engine.renderer, simulation.targets[simulation.index], size);
      const changed = before.some((value, i) => value !== after[i]);
      let disposed = false;
      simulation.targets[0].addEventListener('dispose', () => { disposed = true; });
      engine.apply({ ...defaults, fireQuality: 'high' });
      const high = simulation.targets[0].width;
      engine.apply({ ...defaults, fire: false });
      const released = engine.fireSimulation === null;
      const embersReleased = engine.embers === null;
      engine.dispose();
      canvas.remove();
      return { size, high, changed, disposed, released, embersReleased };
    });
    expect(result.changed).toBe(true);
    expect(result.high).toBeGreaterThan(result.size);
    expect(result.disposed).toBe(true);
    expect(result.released).toBe(true);
    expect(result.embersReleased).toBe(true);
    expect(errors).toEqual([]);
});

test('les braises montent, refroidissent et libèrent leurs ressources', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { EmberSystem } = await import('/src/embers.js');
    const embers = new EmberSystem('low');
    embers.life[0] = 1;
    embers.maxLife[0] = 1;
    embers.velocity[1] = .5;
    embers.update(.2, 0, 0);
    let disposed = false;
    embers.geometry.addEventListener('dispose', () => { disposed = true; });
    const y = embers.positions[1], heat = embers.heat[0];
    embers.dispose();
    return { y, heat, disposed };
  });

  expect(result.y).toBeGreaterThan(0);
  expect(result.heat).toBeLessThan(1);
  expect(result.heat).toBeGreaterThan(0);
  expect(result.disposed).toBe(true);
});

test('l’audio ne démarre pas seul et les trois canaux restent indépendants', async ({ page }) => {
    await page.goto('/#audio');
    await expect(page.locator('#audio-fire-enabled')).not.toBeChecked();
    await expect(page.locator('#audio-wind-enabled')).not.toBeChecked();
    await expect(page.locator('#audio-forest-enabled')).not.toBeChecked();
    await page.locator('#audioMaster').fill('0.25');
    await page.locator('#audio-fire-enabled').check();
    await expect(page.locator('#audio-fire-enabled')).toBeEnabled();
    await expect(page.locator('#audio-fire-enabled')).toBeChecked();
    await expect(page.locator('#audio-status')).not.toContainText('Impossible');
    await page.locator('#audio-wind-enabled').check();
    await expect(page.locator('#audio-wind-enabled')).toBeEnabled();
    await expect(page.locator('#audio-wind-enabled')).toBeChecked();
    await page.locator('#audioForest').fill('0.3');
    await page.locator('#audio-forest-enabled').check();
    await expect(page.locator('#audio-forest-enabled')).toBeChecked();
    await page.locator('#audio-fire-enabled').uncheck();
    await expect(page.locator('#audio-wind-enabled')).toBeChecked();
    await expect(page.locator('#audio-forest-enabled')).toBeChecked();
    await page.reload();
    await expect(page.locator('#audioMaster')).toHaveValue('0.25');
    await expect(page.locator('#audioForest')).toHaveValue('0.3');
    await expect(page.locator('#audio-fire-enabled')).not.toBeChecked();
    await expect(page.locator('#audio-wind-enabled')).not.toBeChecked();
    await expect(page.locator('#audio-forest-enabled')).not.toBeChecked();
});

test('un changement de préférence de mouvement suspend le rendu', async ({ page }) => {
  await lightRendering(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(page.locator('#pause')).toHaveText('Mettre l’aperçu en pause');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('#pause')).toHaveText('Reprendre l’aperçu');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('#pause')).toHaveText('Reprendre l’aperçu');
});

test('les scènes et leurs effets restent modifiables et persistants', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#scenes');
  const fireplace = await page.locator('#scene').screenshot();
  await page.locator('[data-scene="forest"]').click();
  await expect(page.locator('#summary-scene')).toHaveText('Forêt enchantée');
  await expect(page.locator('#fire')).toBeHidden();
  await expect(page.locator('#aurora')).toBeVisible();
  const forest = await page.locator('#scene').screenshot();
  expect(forest.equals(fireplace)).toBe(false);
  await page.locator('#aurora').uncheck();
  const withoutAurora = await page.locator('#scene').screenshot();
  expect(withoutAurora.equals(forest)).toBe(false);
  await page.locator('#stars').uncheck();
  expect((await page.locator('#scene').screenshot()).equals(withoutAurora)).toBe(false);
  await page.locator('#previous-scene').click();
  await expect(page.locator('#fire')).toBeVisible();
  await expect(page.locator('#aurora')).toBeHidden();
  await page.locator('#previous-scene').click();
  await expect(page.locator('#aurora')).not.toBeChecked();
  await page.reload();
  await expect(page.locator('#summary-scene')).toHaveText('Forêt enchantée');
  await expect(page.locator('#aurora')).not.toBeChecked();
  await expect(page.locator('#stars')).not.toBeChecked();
  await expect(page.locator('#error')).toBeHidden();
  expect(errors).toEqual([]);
});

test('le changement de scène libère les ressources et reste stable', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100px;height:100px';
    document.body.append(canvas);
    const engine = new Engine(canvas, defaults, () => {});
    engine.setRunning(false);
    const simulation = engine.fireSimulation;
    let targetDisposed = false, geometryDisposed = false, materialDisposed = false;
    simulation.targets[0].addEventListener('dispose', () => { targetDisposed = true; });
    engine.fire.geometry.addEventListener('dispose', () => { geometryDisposed = true; });
    engine.fireMaterial.addEventListener('dispose', () => { materialDisposed = true; });
    const counts = [];
    for (let i = 0; i < 4; i++) {
      engine.apply({ ...defaults, scene: 'forest' });
      engine.render();
      counts.push(engine.renderer.info.memory.geometries);
      if (engine.fire !== null || engine.roomDetails !== null || engine.fireSimulation !== null) throw new Error('Ressources de la cheminée conservées');
      engine.apply(defaults);
      engine.render();
    }
    engine.dispose();
    canvas.remove();
    return { targetDisposed, geometryDisposed, materialDisposed, counts };
  });
  expect(result.targetDisposed).toBe(true);
  expect(result.geometryDisposed).toBe(true);
  expect(result.materialDisposed).toBe(true);
  expect(new Set(result.counts).size).toBe(1);
});

test('les changements de scène sont transmis à la fenêtre de bureau', async ({ page, context }) => {
  await lightRendering(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  // Les deux pages partagent le processus de rendu : on laisse la page principale compiler ses
  // shaders (SwiftShader) avant d'ouvrir le fond de bureau, qui sinon ne démarre qu'après elle.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const wallpaper = await context.newPage();
  await lightRendering(wallpaper);
  await wallpaper.emulateMedia({ reducedMotion: 'reduce' });
  await wallpaper.goto('/?wallpaper');
  await expect(wallpaper.locator('canvas')).toBeVisible({ timeout: 60000 });
  const before = await wallpaper.locator('canvas').screenshot();
  await page.bringToFront();
  await page.locator('[data-scene="forest"]').click();
  await wallpaper.bringToFront();
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-scene', 'forest', { timeout: 90000 });
  await expect.poll(async () => (await wallpaper.locator('canvas').screenshot()).equals(before), { timeout: 90000 }).toBe(false);
  await expect(wallpaper.locator('canvas')).not.toHaveAttribute('data-error', /.+/);
});

test('les favoris se filtrent, se retirent et persistent sans changer la scène', async ({ page }) => {
  await page.goto('/#scenes');
  await page.locator('#filter-favorites').click();
  await expect(page.locator('#favorites-empty')).toBeVisible();
  await page.locator('#filter-favorites').click();
  await page.locator('[data-favorite="forest"]').click();
  await expect(page.locator('[data-favorite="forest"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#summary-scene')).toHaveText('Cheminée d’hiver');
  await page.reload();
  await expect(page.locator('[data-favorite="forest"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#filter-favorites').click();
  await expect(page.locator('[data-scene-card="fireplace"]')).toBeHidden();
  await expect(page.locator('[data-scene-card="forest"]')).toBeVisible();
  await page.locator('[data-favorite="forest"]').click();
  await expect(page.locator('#favorites-empty')).toBeVisible();
  await expect(page.locator('#filter-favorites')).toBeFocused();
  await page.reload();
  await expect(page.locator('[data-favorite="forest"]')).toHaveAttribute('aria-pressed', 'false');
});

test('l’adaptation réduit puis rétablit le rendu sans changer les préférences', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const settings = { ...defaults, scene: 'forest', automatic: true };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:200px;height:100px';
    document.body.append(canvas);
    const engine = new Engine(canvas, settings, () => {});
    engine.setRunning(false);
    engine.running = true;
    engine.schedule = () => {};
    let now = 10000;
    const sample = frames => {
      now += 6000;
      engine.sampleStart = now-5000;
      engine.sampleFrames = frames-1;
      engine.tick(now);
    };
    const originalWidth = canvas.width;
    sample(50); sample(50);
    const reducedWidth = canvas.width;
    const reducedScale = engine.adaptive.scale;
    // 300 images en 5 s = 60 i/s : la cadence visée par défaut est atteinte.
    for (let i=0; i<12; i++) sample(300);
    const restoredWidth = canvas.width;
    const restoredScale = engine.adaptive.scale;
    const savedScale = engine.settings.scale;
    engine.dispose();
    canvas.remove();
    return { originalWidth, reducedWidth, reducedScale, restoredWidth, restoredScale, savedScale };
  });
  expect(result.reducedWidth).toBeLessThan(result.originalWidth);
  expect(result.reducedScale).toBeLessThan(result.savedScale);
  expect(result.restoredScale).toBe(result.savedScale);
  expect(result.restoredWidth).toBe(result.originalWidth);
});

test('exporter et restaurer les réglages refuse les fichiers invalides sans modifier la scène', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#scenes');
  await page.locator('[data-scene="forest"]').click();
  await page.locator('[data-favorite="forest"]').click();
  await page.locator('#scale').fill('0.5');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#export-settings').click()
  ]);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const backup = Buffer.concat(chunks);
  expect(JSON.parse(backup.toString()).settings.scene).toBe('forest');
  await page.locator('[data-scene="fireplace"]').click();
  await page.locator('#scale').fill('1');
  await page.locator('#import-settings').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{') });
  await expect(page.locator('#backup-status')).toContainText('invalide');
  await expect(page.locator('#summary-scene')).toHaveText('Cheminée d’hiver');
  await page.locator('#import-settings').setInputFiles({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.alloc(65537) });
  await expect(page.locator('#backup-status')).toContainText('64 Ko');
  await page.locator('#import-settings').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backup });
  await expect(page.locator('#backup-status')).toHaveText('Réglages restaurés.');
  await expect(page.locator('#summary-scene')).toHaveText('Forêt enchantée');
  await expect(page.locator('#scale')).toHaveValue('0.5');
  await expect(page.locator('[data-favorite="forest"]')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('#summary-scene')).toHaveText('Forêt enchantée');
  await expect(page.locator('#scale')).toHaveValue('0.5');
});

test('la neige de la forêt rencontre les sapins dans le moteur', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const { snowSurfaceHeight, snowPosition } = await import('/src/snow.js');
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100px;height:100px';
    document.body.append(canvas);
    const engine = new Engine(canvas, { ...defaults, scene: 'forest' }, () => {});
    engine.setRunning(false);
    const tree = engine.forest.snowObstacles[0];
    const surface = snowSurfaceHeight(tree.x, tree.z, engine.forest.snowObstacles);
    // La carte de hauteurs envoyée au shader contient la ramure du sapin.
    const fieldHeight = engine.snowField.floorAt(tree.x, tree.z);
    const buffers = { positions: new Float32Array([tree.x, surface + .01, tree.z]), speeds: new Float32Array([.5]), phases: new Float32Array([0]) };
    const before = snowPosition(buffers, 0, 'forest', { fall: 0, drift: 0, time: 0 }, engine.snowField.floorAt).visible;
    const after = snowPosition(buffers, 0, 'forest', { fall: 1, drift: 0, time: 0 }, engine.snowField.floorAt).visible;
    // Le moteur fait avancer la chute par ses uniformes, sans renvoyer le tampon des flocons.
    const version = engine.snowGeometry.attributes.position.version;
    engine.running = true;
    engine.schedule = () => {};
    engine.tick(100);
    engine.tick(200);
    const fall = engine.snow.material.uniforms.fall.value;
    const uploaded = engine.snowGeometry.attributes.position.version !== version;
    engine.dispose();
    canvas.remove();
    return { surface, fieldHeight, before, after, fall, uploaded };
  });
  expect(Math.abs(result.fieldHeight - result.surface)).toBeLessThan(.35);
  expect(result.before).toBe(true);
  expect(result.after).toBe(false);
  expect(result.fall).toBeGreaterThan(0);
  expect(result.uploaded).toBe(false);
});

test('les fissures des bûches suivent le feu et leurs ressources sont libérées', async ({ page }) => {
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100px;height:100px';
    document.body.append(canvas);
    const engine = new Engine(canvas, defaults, () => {});
    engine.setRunning(false);
    const logs = engine.burningLogs;
    const strong = logs.glow.emissiveIntensity;
    engine.apply({ ...defaults, fireStrength: .4 });
    const weak = logs.glow.emissiveIntensity;
    engine.apply({ ...defaults, fire: false });
    const off = logs.glow.emissiveIntensity;
    let geometryDisposed = false, glowDisposed = false;
    logs.root.children[0].children[0].geometry.addEventListener('dispose', () => { geometryDisposed = true; });
    logs.glow.addEventListener('dispose', () => { glowDisposed = true; });
    engine.apply({ ...defaults, scene: 'forest' });
    const released = engine.burningLogs === null;
    engine.dispose();
    canvas.remove();
    return { strong, weak, off, geometryDisposed, glowDisposed, released };
  });
  expect(result.strong).toBeGreaterThan(result.weak);
  expect(result.weak).toBeGreaterThan(0);
  expect(result.off).toBe(0);
  expect(result.geometryDisposed).toBe(true);
  expect(result.glowDisposed).toBe(true);
  expect(result.released).toBe(true);
  expect(errors).toEqual([]);
});

test('le vent déforme le feu et agit sur le champ de combustion', async ({ page }) => {
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const neutral = await page.locator('#scene').screenshot();
  await page.locator('#wind').fill('1');
  expect((await page.locator('#scene').screenshot()).equals(neutral)).toBe(false);
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const { FireSimulation } = await import('/src/fire-simulation.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100px;height:100px';
    document.body.append(canvas);
    const engine = new Engine(canvas, defaults, () => {});
    engine.setRunning(false);
    const left = new FireSimulation(engine.renderer, 'low');
    const right = new FireSimulation(engine.renderer, 'low');
    for (let i=0; i<20; i++) {
      left.step(.05, i*.05, 1, -1);
      right.step(.05, i*.05, 1, 1);
    }
    // Le champ du feu est en demi-flottants quand le GPU le permet : on relit en octets 0–255.
    const readField = (renderer, target, size) => {
      const bytes = new Uint8Array(size*size*4);
      if (target.texture.type === 1016) {
        const half = new Uint16Array(size*size*4);
        renderer.readRenderTargetPixels(target, 0, 0, size, size, half);
        for (let i = 0; i < half.length; i++) {
          const h = half[i], e = (h >> 10) & 31, m = h & 1023;
          const value = (e === 0 ? m / 1024 * 2 ** -14 : e === 31 ? 65504 : (1 + m / 1024) * 2 ** (e - 15)) * (h & 32768 ? -1 : 1);
          bytes[i] = Math.max(0, Math.min(255, Math.round(value * 255)));
        }
      } else renderer.readRenderTargetPixels(target, 0, 0, size, size, bytes);
      return bytes;
    };
    const size = left.targets[0].width;
    const a = readField(engine.renderer, left.targets[left.index], size);
    const b = readField(engine.renderer, right.targets[right.index], size);
    let leftVelocity = 0, rightVelocity = 0;
    for (let i=0; i<a.length; i+=4) { leftVelocity += a[i]; rightVelocity += b[i]; }
    left.dispose(); right.dispose(); engine.dispose(); canvas.remove();
    return { leftVelocity, rightVelocity };
  });
  expect(result.rightVelocity).toBeGreaterThan(result.leftVelocity);
  expect(errors).toEqual([]);
});

test('le brouillard de la forêt est réglable, désactivable et conservé', async ({ page }) => {
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('#fog')).toBeHidden();
  await page.locator('[data-scene="forest"]').click();
  await page.locator('#fogDensity').fill('0.08');
  const dense = await page.locator('#scene').screenshot();
  await page.locator('#fog').uncheck();
  await expect(page.locator('#fogDensity')).toBeDisabled();
  expect((await page.locator('#scene').screenshot()).equals(dense)).toBe(false);
  await page.reload();
  await expect(page.locator('#fog')).not.toBeChecked();
  await expect(page.locator('#fogDensity')).toHaveValue('0.08');
  await page.locator('#fog').check();
  await expect(page.locator('#fogDensity')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('les sapins bougent avec le vent et reviennent au repos si l’animation est coupée', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.locator('[data-scene="forest"]').click();
  await page.locator('#wind').fill('1');
  await page.locator('#treeMotion').uncheck();
  await page.reload();
  await expect(page.locator('#treeMotion')).not.toBeChecked();
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100px;height:100px';
    document.body.append(canvas);
    const settings = { ...defaults, scene: 'forest' };
    const engine = new Engine(canvas, settings, () => {});
    engine.setRunning(false);
    const mesh = engine.scene.children.find(object => object.isInstancedMesh);
    const base = mesh.instanceMatrix.array.slice();
    engine.apply({ ...settings, wind: 1 });
    const moved = mesh.instanceMatrix.array.some((value, i) => value !== base[i]);
    engine.apply({ ...settings, wind: 1, treeMotion: false });
    const restored = mesh.instanceMatrix.array.every((value, i) => value === base[i]);
    const version = mesh.instanceMatrix.version;
    engine.running = true;
    engine.schedule = () => {};
    engine.tick(200);
    const stationary = mesh.instanceMatrix.version === version;
    engine.dispose();
    canvas.remove();
    return { moved, restored, stationary };
  });
  expect(result).toEqual({ moved: true, restored: true, stationary: true });
});

test('les budgets de neige et de feu affichés correspondent aux ressources du moteur', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#resource-stats')).toContainText('Neige :');
  await expect(page.locator('#resource-stats')).toContainText('Feu :');
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100px;height:100px';
    document.body.append(canvas);
    let stats;
    const { FLAKES_PER_PARTICLE } = await import('/src/snow.js');
    const settings = { ...defaults, particles: 120, fireQuality: 'high' };
    const engine = new Engine(canvas, settings, () => {}, value => { stats = value; });
    engine.setRunning(false);
    const high = { ...stats };
    const bytesPerChannel = engine.fireSimulation.bytesPerChannel;
    engine.apply({ ...settings, particles: 40, fireQuality: 'low' });
    const low = { ...stats };
    engine.apply({ ...settings, snow: false, fire: false });
    const off = { ...stats };
    engine.dispose();
    canvas.remove();
    return { high, low, off, flakes: FLAKES_PER_PARTICLE, bytesPerChannel };
  });
  // Chaque unité de densité anime plusieurs flocons sur le GPU (24 octets de graines par flocon).
  expect(result.high.snowBytes).toBe(120*result.flakes*24);
  expect(result.low.snowBytes).toBe(40*result.flakes*24);
  // Champ du feu en demi-flottants quand le GPU le permet (2 cibles RGBA).
  expect(result.high.firePixelBytes).toBe(160*160*4*result.bytesPerChannel*2);
  expect(result.low.firePixelBytes).toBe(48*48*4*result.bytesPerChannel*2);
  expect(result.off.snowBytes).toBe(0);
  expect(result.off.firePixelBytes).toBe(0);
  expect(result.high.treeBytes).toBeGreaterThan(0);
});

test('le fond de bureau se suspend indépendamment et respecte le mouvement réduit', async ({ page, context }) => {
  await lightRendering(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  // Sous SwiftShader, toutes les pages partagent un même GPU logiciel : l'aperçu principal en pause
  // laisse le fond de bureau compiler ses shaders (et vérifie au passage qu'il tourne indépendamment).
  await page.locator('#pause').click();
  await expect(page.locator('#pause')).toHaveText('Reprendre l’aperçu');
  const wallpaper = await context.newPage();
  await lightRendering(wallpaper);
  await wallpaper.emulateMedia({ reducedMotion: 'no-preference' });
  await wallpaper.goto('/?wallpaper');
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-running', 'true', { timeout: 90000 });
  // Les premières images (compilation des shaders) bloquent le fil principal : on les laisse passer
  // avant de mesurer la réaction à la pause.
  await wallpaper.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const setPause = async value => page.evaluate(paused => {
    const key = 'winterlight.settings.v1';
    const settings = JSON.parse(localStorage.getItem(key) || '{}');
    localStorage.setItem(key, JSON.stringify({ ...settings, wallpaperPaused: paused }));
  }, value);
  await setPause(true);
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-running', 'false');
  const pausedFrame = await wallpaper.locator('canvas').screenshot();
  await wallpaper.waitForTimeout(500);
  expect((await wallpaper.locator('canvas').screenshot()).equals(pausedFrame)).toBe(true);
  await setPause(false);
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-running', 'true');
  await wallpaper.waitForTimeout(500);
  expect((await wallpaper.locator('canvas').screenshot()).equals(pausedFrame)).toBe(false);
  await wallpaper.emulateMedia({ reducedMotion: 'reduce' });
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-running', 'false');
  await setPause(true);
  await wallpaper.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-running', 'false');
  await setPause(false);
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-running', 'true');
  await expect(wallpaper.locator('canvas')).not.toHaveAttribute('data-error', /.+/);
});

test('le journal local se télécharge et peut être effacé', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-scene="forest"]').click();
  // Le journal est rangé dans un volet repliable « Assistance et journal technique » : on l'ouvre d'abord.
  await page.locator('#diagnostics > summary').click();
  await expect(page.locator('#export-diagnostics')).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#export-diagnostics').click()
  ]);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const journal = JSON.parse(Buffer.concat(chunks).toString());
  expect(journal.format).toBe('winterlight-diagnostics');
  expect(journal.events.map(event => event.code)).toContain('scene-changed');
  expect(journal.events.every(event => Object.keys(event).sort().join() === 'code,level,time')).toBe(true);
  await page.locator('#clear-diagnostics').click();
  await expect(page.locator('#diagnostics-status')).toHaveText('Journal local effacé.');
  expect(await page.evaluate(() => localStorage.getItem('winterlight.diagnostics.v1'))).toBeNull();
});

test('le volume du feu présente plusieurs langues distinctes', async ({ page }) => {
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:256px;height:256px';
    document.body.append(canvas);
    const engine = new Engine(canvas, { ...defaults, fireQuality: 'high', snow: false }, () => {});
    engine.setRunning(false);
    engine.renderer.setClearColor(0);
    engine.scene.traverse(object => {
      if ((object.isMesh || object.isPoints) && object !== engine.fire) object.visible = false;
    });
    engine.camera.position.set(0, 1.25, 4);
    engine.camera.lookAt(0, 1.25, -2.05);
    for (let i=0; i<50; i++) engine.fireSimulation.step(.05, i*.05, 1);
    engine.fireMaterial.uniforms.time.value = 2.5;
    engine.fireMaterial.uniforms.fluid.value = engine.fireSimulation.texture;
    const target = engine.fireSimulation.targets[1-engine.fireSimulation.index];
    engine.renderer.setRenderTarget(target);
    engine.render();
    // Le champ du feu est en demi-flottants quand le GPU le permet : on relit en octets 0–255.
    const readField = (renderer, target, size) => {
      const bytes = new Uint8Array(size*size*4);
      if (target.texture.type === 1016) {
        const half = new Uint16Array(size*size*4);
        renderer.readRenderTargetPixels(target, 0, 0, size, size, half);
        for (let i = 0; i < half.length; i++) {
          const h = half[i], e = (h >> 10) & 31, m = h & 1023;
          const value = (e === 0 ? m / 1024 * 2 ** -14 : e === 31 ? 65504 : (1 + m / 1024) * 2 ** (e - 15)) * (h & 32768 ? -1 : 1);
          bytes[i] = Math.max(0, Math.min(255, Math.round(value * 255)));
        }
      } else renderer.readRenderTargetPixels(target, 0, 0, size, size, bytes);
      return bytes;
    };
    const pixels = readField(engine.renderer, target, 160);
    let separated = false;
    for (let y=65; y<100; y++) {
      let run = 0, segments = 0;
      for (let x=50; x<=110; x++) {
        if (pixels[(y*160+x)*4] > 40) run++;
        else { if (run >= 2) segments++; run = 0; }
      }
      if (run >= 2) segments++;
      if (segments >= 2) { separated = true; break; }
    }
    engine.renderer.setRenderTarget(null);
    engine.dispose();
    canvas.remove();
    return separated;
  });
  expect(result).toBe(true);
  expect(errors).toEqual([]);
});

test('la scène sapin possède ses propres décorations et se conserve', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.locator('[data-scene="tree"]').click();
  await expect(page.locator('#summary-scene')).toHaveText('Sapin de Noël');
  await expect(page.locator('#fire')).toBeHidden();
  await expect(page.locator('#lights')).toBeVisible();
  for (const id of ['snow', 'snowSpeed', 'wind', 'particles']) {
    await expect(page.locator(`#${id}`)).toBeHidden();
  }
  let image = await page.locator('#scene').screenshot();
  for (const id of ['treeOrnaments', 'treeSnow', 'treeGifts', 'lights']) {
    await page.locator(`#${id}`).uncheck();
    const next = await page.locator('#scene').screenshot();
    expect(next.equals(image), id).toBe(false);
    image = next;
  }
  await page.locator('#treeQuality').selectOption('low');
  await expect(page.locator('#profile')).toHaveValue('custom');
  await page.locator('[data-favorite="tree"]').click();
  await page.reload();
  await expect(page.locator('#summary-scene')).toHaveText('Sapin de Noël');
  await expect(page.locator('#treeQuality')).toHaveValue('low');
  await expect(page.locator('#treeOrnaments')).not.toBeChecked();
  await expect(page.locator('[data-favorite="tree"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-scene="forest"]').click();
  for (const id of ['snow', 'snowSpeed', 'wind', 'particles']) {
    await expect(page.locator(`#${id}`)).toBeVisible();
  }
  await expect(page.locator('#error')).toBeHidden();
  expect(errors).toEqual([]);
});

test('le détail du sapin réduit et libère effectivement ses instances', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100px;height:100px';
    document.body.append(canvas);
    const settings = { ...defaults, scene: 'tree', treeQuality: 'high' };
    let reported;
    const engine = new Engine(canvas, settings, () => {}, stats => { reported = stats; });
    engine.setRunning(false);
    const highCount = engine.treeScene.branchCount, highBytes = engine.treeScene.branchMatrixBytes, highReported = reported.treeBytes;
    const fallingSnowBytes = engine.snowPositions.byteLength;
    let highDisposed = false;
    engine.scene.traverse(object => {
      if (object.isInstancedMesh && object.count === highCount)
        object.addEventListener('dispose', () => { highDisposed = true; });
    });

    engine.apply({ ...settings, treeQuality: 'low' });
    const lowCount = engine.treeScene.branchCount, lowBytes = engine.treeScene.branchMatrixBytes, lowReported = reported.treeBytes;
    let geometryDisposed = false;
    engine.scene.traverse(object => {
      if (object.isInstancedMesh && object.count === lowCount)
        object.geometry.addEventListener('dispose', () => { geometryDisposed = true; });
    });
    engine.apply({ ...settings, scene: 'forest' });
    const released = engine.treeScene === null;
    const restoredSnowBytes = engine.snowPositions.byteLength;
    engine.dispose(); canvas.remove();
    return { highCount, highBytes, lowCount, lowBytes, highReported, lowReported, highDisposed, geometryDisposed, released, fallingSnowBytes, restoredSnowBytes };
  });
  expect(result.highCount).toBeGreaterThan(result.lowCount);
  expect(result.highBytes).toBeGreaterThan(result.lowBytes);
  expect(result.highReported).toBe(result.highBytes);
  expect(result.lowReported).toBe(result.lowBytes);
  expect(result.highDisposed).toBe(true);
  expect(result.fallingSnowBytes).toBe(0);
  expect(result.restoredSnowBytes).toBeGreaterThan(0);
  expect(result.geometryDisposed).toBe(true);
  expect(result.released).toBe(true);
});

test('les silhouettes se comparent sans imposer de sapin ni de décorations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const settings = JSON.parse(localStorage.getItem('winterlight.settings.v1')) ?? {};
    localStorage.setItem('winterlight.settings.v1', JSON.stringify({
      ...settings, language: 'fr', onboarded: true,
      scene: 'tree', textureQuality: 'low', treeQuality: 'low', scale: .5, bloom: false,
      treeOrnaments: false, treeSnow: false, treeGifts: true, lights: false
    }));
  });
  await page.goto('/');
  await page.locator('[data-interior-scenes] .tree-gallery summary').click();
  const swatch = page.locator('[data-model]').nth(1);
  const id = await swatch.getAttribute('data-model');
  const before = await page.locator('#scene').screenshot();
  await swatch.click();
  await expect(swatch).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#treeModel')).toHaveValue(id);
  const after = await page.locator('#scene').screenshot();
  expect(after.equals(before)).toBe(false);
  await page.locator('#treeModel').selectOption('none');
  expect((await page.locator('#scene').screenshot()).equals(after)).toBe(false);
  await expect(page.locator('#treeSnow')).toBeHidden();
  await expect(page.locator('#treeGifts')).toBeChecked();
  await page.locator('#landscapeTrees').uncheck();
  await page.reload();
  await expect(page.locator('#treeModel')).toHaveValue('none');
  await expect(page.locator('#landscapeTrees')).not.toBeChecked();
  await page.locator('[data-scene="cabin"]').click();
  await expect(page.locator('#treeModel')).toHaveValue('none');
  await expect(page.locator('#lights')).toBeVisible();
  await page.locator('#treeModel').selectOption(id);
  await expect(page.locator('#treeOrnaments')).not.toBeChecked();
  await page.locator('[data-scene="photo"]').click();
  await expect(page.locator('#treeModel')).toBeHidden();
  await expect(page.locator('#landscapeTrees')).toBeVisible();
  await expect(page.locator('#photoIndex')).toBeVisible();
  await expect(page.locator('#error')).toBeHidden();
});

test('la nuit hivernale conserve ses effets et se synchronise avec le bureau', async ({ page, context }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await lightRendering(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const wallpaper = await context.newPage();
  await lightRendering(wallpaper);
  await wallpaper.emulateMedia({ reducedMotion: 'reduce' });
  await wallpaper.goto('/?wallpaper');
  await page.bringToFront();
  await page.locator('[data-scene="night"]').click();
  await expect(page.locator('#summary-scene')).toHaveText('Nuit d’hiver');
  await expect(page.locator('#clouds')).toBeVisible();
  await expect(page.locator('#aurora')).toBeVisible();
  await expect(page.locator('#lights')).toBeHidden();
  const cloudy = await page.locator('#scene').screenshot();
  await page.locator('#clouds').uncheck();
  expect((await page.locator('#scene').screenshot()).equals(cloudy)).toBe(false);
  await page.locator('[data-favorite="night"]').click();
  await wallpaper.bringToFront();
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-scene', 'night');
  await expect(wallpaper.locator('canvas')).not.toHaveAttribute('data-error', /.+/);
  await page.reload();
  await expect(page.locator('#summary-scene')).toHaveText('Nuit d’hiver');
  await expect(page.locator('#clouds')).not.toBeChecked();
  await expect(page.locator('[data-favorite="night"]')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('la nuit anime les nuages et libère ses ressources en changeant de scène', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100px;height:100px';
    document.body.append(canvas);
    const settings = { ...defaults, scene: 'night', wind: 1 };
    const engine = new Engine(canvas, settings, () => {});
    engine.setRunning(false);
    const cloud = engine.forest.clouds;
    let geometryDisposed = false, materialDisposed = false;
    cloud.geometry.addEventListener('dispose', () => { geometryDisposed = true; });
    cloud.material.addEventListener('dispose', () => { materialDisposed = true; });
    engine.running = true;
    engine.tick(200);
    engine.setRunning(false);
    const animated = cloud.material.uniforms.time.value > 0;
    const snowBytes = engine.snowPositions.byteLength;
    engine.apply({ ...settings, scene: 'tree' });
    const released = engine.forest === null;
    engine.dispose();
    canvas.remove();
    return { animated, snowBytes, released, geometryDisposed, materialDisposed };
  });
  expect(result.animated).toBe(true);
  expect(result.snowBytes).toBeGreaterThan(0);
  expect(result.released).toBe(true);
  expect(result.geometryDisposed).toBe(true);
  expect(result.materialDisposed).toBe(true);
});

test('la collection affiche les seize décors 3D et conserve la sélection', async ({ page, context }) => {
  test.setTimeout(600000); // 16 décors en rendu logiciel (SwiftShader)
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  // (le beforeEach a déjà écrit les réglages : l'ancien garde « si absents » n'allégeait jamais le rendu)
  await lightRendering(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const backgrounds = [];
  page.on('request', request => { if (request.url().includes('.jpeg')) backgrounds.push(request.url()); });
  await page.locator('[data-scene="photo"]').click();
  await expect(page.locator('#photoIndex option')).toHaveCount(16);
  await expect(page.locator('#snow')).toBeVisible();
  await expect(page.locator('#cameraAngle')).toBeVisible();
  for (let i = 1; i < 16; i++) {
    await page.locator('#photoIndex').selectOption(String(i));
    await expect(page.locator('#error')).toBeHidden();
  }
  await page.reload();
  await expect(page.locator('#summary-scene')).toHaveText(/^Décors d’hiver/);
  await expect(page.locator('#photoIndex')).toHaveValue('15');
  const wallpaper = await context.newPage();
  await wallpaper.emulateMedia({ reducedMotion: 'reduce' });
  await wallpaper.goto('/?wallpaper');
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-scene', 'photo');
  await expect(wallpaper.locator('canvas')).not.toHaveAttribute('data-error', /.+/);
  expect(errors).toEqual([]);
  expect(backgrounds).toEqual([]);
});

test('les décors reconstruits animent leurs éléments et libèrent leurs ressources', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100px;height:100px';
    document.body.append(canvas);
    const settings = { ...defaults, scene: 'photo', treeQuality: 'low', textureQuality: 'low', shadows: false };
    const engine = new Engine(canvas, settings, () => {});
    engine.setRunning(false);
    const first = engine.reference.root.children.find(object => object.isMesh).geometry;
    let firstDisposed = false, secondDisposed = false;
    first.addEventListener('dispose', () => { firstDisposed = true; });
    engine.apply({ ...settings, photoIndex: 9 });
    const lake = engine.reference.root.children.find(object => object.name === 'reflecting-lake');
    const second = lake.getRenderTarget();
    second.addEventListener('dispose', () => { secondDisposed = true; });
    const noBackgroundImage = !engine.scene.background?.isTexture;
    engine.running = true;
    engine.schedule = () => {};
    engine.tick(200);
    const animated = engine.forest.sky.material.uniforms.time.value > 0;
    const snowBytes = engine.snowPositions.byteLength;
    engine.apply(defaults);
    engine.dispose();
    canvas.remove();
    return { firstDisposed, secondDisposed, noBackgroundImage, animated, snowBytes };
  });
  expect(result.firstDisposed).toBe(true);
  expect(result.secondDisposed).toBe(true);
  expect(result.noBackgroundImage).toBe(true);
  expect(result.animated).toBe(true);
  expect(result.snowBytes).toBeGreaterThan(0);
});

test('le chalet possède un feu réglable et se synchronise avec le bureau', async ({ page, context }) => {
  test.setTimeout(240000); // trois rendus du chalet puis le fond d'écran, sous SwiftShader
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await lightRendering(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const fireplace = await page.locator('#scene').screenshot();
  await page.locator('[data-scene="cabin"]').click();
  await expect(page.locator('#summary-scene')).toHaveText('Chalet d’hiver');
  await expect(page.locator('#fire')).toBeVisible();
  await expect(page.locator('#snow')).toBeVisible();
  const cabin = await page.locator('#scene').screenshot();
  expect(cabin.equals(fireplace)).toBe(false);
  await page.locator('#cabinLight').fill('0');
  expect((await page.locator('#scene').screenshot()).equals(cabin)).toBe(false);
  await page.locator('#fire').uncheck();
  expect((await page.locator('#scene').screenshot()).equals(cabin)).toBe(false);
  await page.locator('[data-favorite="cabin"]').click();
  // Sous SwiftShader, deux pages de même origine partagent un processus de rendu : la page principale
  // est fermée pendant que le fond d'écran construit le chalet, puis rouverte (les réglages sont persistés).
  await page.close();
  const wallpaper = await context.newPage();
  await wallpaper.emulateMedia({ reducedMotion: 'reduce' });
  await wallpaper.goto('/?wallpaper');
  await expect(wallpaper.locator('canvas')).toHaveAttribute('data-scene', 'cabin', { timeout: 60000 });
  await expect(wallpaper.locator('canvas')).not.toHaveAttribute('data-error', /.+/, { timeout: 60000 });
  await wallpaper.close();
  const reopened = await context.newPage();
  reopened.on('pageerror', error => errors.push(error.message));
  reopened.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await reopened.goto('/');
  await expect(reopened.locator('#summary-scene')).toHaveText('Chalet d’hiver');
  await expect(reopened.locator('#fire')).not.toBeChecked();
  await expect(reopened.locator('#cabinLight')).toHaveValue('0');
  await expect(reopened.locator('[data-favorite="cabin"]')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('le chalet libère ses textures et garde la neige à l’extérieur', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { Engine } = await import('/src/engine.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100px;height:100px';
    document.body.append(canvas);
    const engine = new Engine(canvas, { ...defaults, scene: 'cabin' }, () => {});
    engine.setRunning(false);
    const texture = engine.roomDetails.planks.material.map;
    let disposed = false;
    texture.addEventListener('dispose', () => { disposed = true; });
    const outside = Array.from(engine.snowSpeeds).every((_, i) => engine.snowPositions[i*3+2] < -4);
    engine.apply({ ...defaults, scene: 'forest' });
    const released = engine.cabin === null;
    engine.dispose();
    canvas.remove();
    return { outside, released, disposed };
  });
  expect(result).toEqual({ outside: true, released: true, disposed: true });
});

for (const [platform, backend, reason] of [
  ['windows', 'windows', 'Le fond animé Windows'],
  ['linux', 'wayland', 'Le fond animé Wayland'],
  ['linux', 'x11', 'Le fond animé X11']
]) {
  test(`la plateforme ${backend} signale honnêtement son intégration indisponible`, async ({ page }) => {
    await page.addInitScript(({ platform, backend, reason }) => {
      window.__TAURI_INTERNALS__ = {
        invoke: async command => {
          if (command === 'get_desktop_capabilities') return {
            platform, backend, wallpaperSupported: false, wallpaperActive: false, reason
          };
          if (command === 'begin_wallpaper_sync') return 1;
          if (command === 'sync_wallpaper_settings') return null;
          throw new Error(`Unexpected command: ${command}`);
        }
      };
    }, { platform, backend, reason });
    await page.goto('/');
    await expect(page.locator('#wallpaper')).toBeHidden();
    await expect(page.locator('#wallpaper-status')).toHaveText(`Non disponible · ${backend}`);
    await expect(page.locator('#platform-note')).toContainText(reason);
  });
}

test('la fenêtre principale retrouve un bureau macOS déjà actif après son rechargement', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { value: 'Linux x86_64' });
    window.__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        if (command === 'get_desktop_capabilities') return {
          platform: 'macos', backend: 'appkit', wallpaperSupported: true,
          wallpaperActive: true, reason: 'Intégration macOS expérimentale.'
        };
        if (command === 'begin_wallpaper_sync') return 1;
        if (command === 'sync_wallpaper_settings') return null;
        if (command === 'set_wallpaper') return args.enabled;
        throw new Error(`Unexpected command: ${command}`);
      }
    };
  });
  // Le mouvement réduit (beforeEach) affiche « En pause · mouvement réduit » : on le désactive pour retrouver « Actif ».
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(page.locator('#wallpaper')).toHaveText('Désactiver le bureau');
  await expect(page.locator('#wallpaper-status')).toContainText('Actif');
  await expect(page.locator('#pause')).toHaveText('Reprendre l’aperçu');
  await page.reload();
  await expect(page.locator('#wallpaper')).toHaveText('Désactiver le bureau');
  await expect(page.locator('#wallpaper-status')).toContainText('Actif');
});
