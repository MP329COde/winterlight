import { test, expect } from '@playwright/test';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { editorPlugin } from '../tools/editor-server.mjs';

let server, dir, origin;
test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'winterlight-import-e2e-'));
  server = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-editor', logLevel: 'error', clearScreen: false,
    plugins: [editorPlugin({ dir })], server: { host: '127.0.0.1', port: 0, watch: { ignored: [`${dir}/**`] } } });
  await server.listen();
  origin = server.resolvedUrls.local[0].replace(/\/$/, '');
});
test.afterAll(async () => {
  await server?.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

// Petite maison : chaque pièce est un élément séparé.
const part = (id, type, position, params = {}) => ({ id, type, position, params });
const house = { format: 1, id: 'maison-test', base: 'empty', label: { fr: 'Maison importée' },
  camera: { position: [6, 3.4, 9], target: [0, 1.6, 0], fov: 40 }, settings: { skyMood: 'blueHour' },
  elements: [
    part('berge', 'slab', [0, 0, 1], { points: [[-6, 0, 3], [6, 0, 3], [6, 0, -4], [-6, 0, -4]], snow: .12 }),
    part('mur-avant', 'wall', [0, .3, 0], { points: [[-2, 0, 0], [2, 0, 0], [2, 2.4, 0], [0, 3.6, 0], [-2, 2.4, 0]] }),
    part('toit-gauche', 'roof', [0, .3, 0], { points: [[-2.4, 2.2, .4], [0, 3.7, .4], [0, 3.7, -2.4], [-2.4, 2.2, -2.4]] }),
    part('toit-droit', 'roof', [0, .3, 0], { points: [[0, 3.7, .4], [2.4, 2.2, .4], [2.4, 2.2, -2.4], [0, 3.7, -2.4]] }),
    part('terrasse', 'slab', [0, 0, 1], { points: [[-2.6, .3, .9], [2.6, .3, .9], [2.6, .3, -1], [-2.6, .3, -1]], thickness: .18 }),
    part('escalier', 'stairs', [0, 0, 1], { points: [[0, 0, 1.6], [0, .3, .9]], steps: 3 }),
    part('garde-corps', 'railing', [0, .3, 1.85], { points: [[-2.6, 0, 0], [-.9, 0, 0]] }),
    part('fenetre', 'window', [-1, 1.6, .06], { width: 1.1, height: .9 }),
    part('porte', 'frontdoor', [.9, .3, .08])
  ] };

test('une scène importée se retouche élément par élément dans l’éditeur', async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.request.post(`${origin}/__editor/scenes/depart`, {
    headers: { 'X-Winterlight-Editor': '1' }, data: { format: 1, id: 'depart', base: 'empty', label: { fr: 'Départ' } }
  });
  await page.goto(`${origin}/editor.html?scene=depart`);
  await expect(page.locator('#ed-status')).toContainText(/prête|ready/, { timeout: 120000 });
  await page.locator('[data-editor-mode=advanced]').click();
  const source = join(dir, 'scene.json');
  await writeFile(source, JSON.stringify(house));
  await page.locator('#ed-import-scene ~ input[type=file][multiple]').setInputFiles(source);
  await expect(page.locator('#ed-status')).toContainText('Maison importée', { timeout: 120000 });
  await expect(page.locator('#ed-hierarchy [data-element]')).toHaveCount(house.elements.length);
  await page.waitForTimeout(4000);
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'import-1.png') });

  await page.locator('[data-rail=objects]').click();
  await page.locator('#ed-hierarchy [data-element=fenetre]').click();
  await page.keyboard.press('Delete');
  await expect(page.locator('#ed-hierarchy [data-element]')).toHaveCount(house.elements.length - 1);
  await page.waitForTimeout(2000);
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'import-2.png') });
  await page.keyboard.press('Control+s');
  await expect(page.locator('#ed-status')).toContainText(/Enregistré|Saved/);
  const saved = JSON.parse(await readFile(join(dir, 'scenes', 'maison-test.json'), 'utf8'));
  expect(saved.elements.map(item => item.id)).not.toContain('fenetre');
  expect(saved.elements.map(item => item.id)).toContain('mur-avant');
  expect(errors).toEqual([]);
});

// Contrôle visuel d'une sortie du moteur : SCENE_DIR=<dossier avec scene.json> SHOTS=<dossier>.
test('une scène du moteur s’importe et se voit depuis sa caméra', async ({ page }) => {
  test.skip(!process.env.SCENE_DIR, 'SCENE_DIR non fourni');
  test.setTimeout(600000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.request.post(`${origin}/__editor/scenes/accueil`, {
    headers: { 'X-Winterlight-Editor': '1' }, data: { format: 1, id: 'accueil', base: 'empty', label: { fr: 'Accueil' } }
  });
  await page.goto(`${origin}/editor.html?scene=accueil`);
  await expect(page.locator('#ed-status')).toContainText(/prête|ready/, { timeout: 120000 });
  await page.locator('[data-editor-mode=advanced]').click();
  const files = (await readdir(process.env.SCENE_DIR)).filter(name => /^scene\.json$|\.glb$/.test(name)).map(name => join(process.env.SCENE_DIR, name));
  await page.locator('#ed-import-scene ~ input[type=file][multiple]').setInputFiles(files);
  await expect(page.locator('#ed-status')).toContainText(/importée|Scène invalide|manquants|rror/, { timeout: 240000 });
  console.log(await page.locator('#ed-status').innerText());
  await page.waitForTimeout(8000);
  await page.evaluate(() => window.__editor.viewport.viewFromSceneCamera());
  await page.waitForTimeout(6000);
  await page.screenshot({ path: join(process.env.SHOTS, 'moteur.png') });
  console.log('erreurs :', errors.join(' | ') || 'aucune');
});
