import { test, expect } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { editorPlugin } from '../tools/editor-server.mjs';
import { makeCubeGlb } from '../test/fixtures/glb.js';

// L'éditeur tourne sur son propre serveur, avec un dossier de contenu jetable.
let server, dir, origin;
test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'winterlight-editor-e2e-'));
  server = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-editor', logLevel: 'error', clearScreen: false,
    plugins: [editorPlugin({ dir })], server: { host: '127.0.0.1', port: 0, watch: { ignored: [`${dir}/**`] } } });
  await server.listen();
  origin = server.resolvedUrls.local[0].replace(/\/$/, '');
});
test.afterAll(async () => {
  await server?.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

const sceneFile = async id => JSON.parse(await readFile(join(dir, 'scenes', `${id}.json`), 'utf8'));

test('l’éditeur crée un fond, ajoute un élément, le déplace et enregistre le JSON', async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const created = await page.request.post(`${origin}/__editor/scenes/essai`, {
    headers: { 'X-Winterlight-Editor': '1' },
    data: { format: 1, id: 'essai', base: 'empty', label: { fr: 'Essai e2e' }, camera: { position: [5, 3, 6], target: [0, 1, 0], fov: 40 } }
  });
  expect(created.status()).toBe(201);
  await page.goto(`${origin}/editor.html?scene=essai`);
  await expect(page.locator('#ed-status')).toContainText(/prête|ready/, { timeout: 120000 });
  await expect(page.locator('#ed-inspector h2')).toHaveText('Essai e2e');

  // Ajout d'un cadeau depuis la bibliothèque : il devient la sélection.
  await page.locator('[data-add=gift]').click();
  await expect(page.locator('#ed-hierarchy [data-element=cadeau]')).toHaveClass(/selected/);
  await expect(page.locator('.ed-dirty')).toBeVisible();

  // Déplacement par l'inspecteur.
  const x = page.locator('[data-field=position] input[data-axis=x]');
  await x.fill('1.25');
  await x.press('Enter');
  // Le champ « forme » est de niveau Avancé : on passe en mode Avancé comme le ferait l'utilisateur.
  await page.locator('[data-editor-mode=advanced]').click();
  await page.locator('[data-field=style] select').selectOption('hatbox');
  await expect.poll(() => page.evaluate(() => window.__editor.viewport.overlay.holder('cadeau').position.x)).toBeCloseTo(1.25);

  // Annuler / rétablir le changement de forme.
  await page.locator('#ed-undo').click();
  await expect(page.locator('[data-field=style] select')).toHaveValue('parcel');
  await page.locator('#ed-redo').click();
  await expect(page.locator('[data-field=style] select')).toHaveValue('hatbox');

  await page.keyboard.press('Control+s');
  await expect(page.locator('#ed-status')).toContainText(/Enregistré|Saved/);
  await expect(page.locator('.ed-dirty')).toBeHidden();
  const saved = await sceneFile('essai');
  expect(saved.elements).toHaveLength(1);
  expect(saved.elements[0]).toMatchObject({ id: 'cadeau', type: 'gift', params: { style: 'hatbox' } });
  expect(saved.elements[0].position[0]).toBeCloseTo(1.25);
  const catalog = JSON.parse(await readFile(join(dir, 'bake-catalog.json'), 'utf8'));
  expect(catalog.variants.some(item => item.id === 'essai')).toBe(true);
  expect(errors).toEqual([]);
});

test('un modèle glTF importé est copié dans content/models et ajouté à la scène', async ({ page }) => {
  test.setTimeout(240000);
  await page.request.post(`${origin}/__editor/scenes/modeles`, {
    headers: { 'X-Winterlight-Editor': '1' }, data: { format: 1, id: 'modeles', base: 'empty', label: { fr: 'Modèles' } }
  });
  await page.goto(`${origin}/editor.html?scene=modeles`);
  await expect(page.locator('#ed-status')).toContainText(/prête|ready/, { timeout: 120000 });
  await page.locator('#ed-library input[type=file]').setInputFiles({ name: 'Lanterne.glb', mimeType: 'model/gltf-binary', buffer: makeCubeGlb() });
  await expect(page.locator('#ed-status')).toContainText(/importé|imported/);
  await page.locator('[data-rail=objects]').click();
  await expect(page.locator('#ed-hierarchy [data-element=lanterne]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    let meshes = 0;
    window.__editor.viewport.overlay.holder('lanterne').traverse(object => { if (object.isMesh) meshes++; });
    return meshes;
  })).toBe(1);
  await page.keyboard.press('Control+s');
  await expect(page.locator('#ed-status')).toContainText(/Enregistré|Saved/);
  expect((await sceneFile('modeles')).elements[0]).toMatchObject({ type: 'model', model: 'content/models/lanterne.glb' });
});

test('plusieurs modèles importés d’un coup : posés côte à côte, sélectionnés, annulables en une fois', async ({ page }) => {
  test.setTimeout(240000);
  await page.request.post(`${origin}/__editor/scenes/lot`, {
    headers: { 'X-Winterlight-Editor': '1' }, data: { format: 1, id: 'lot', base: 'empty', label: { fr: 'Lot' } }
  });
  await page.goto(`${origin}/editor.html?scene=lot`);
  await expect(page.locator('#ed-status')).toContainText(/prête|ready/, { timeout: 120000 });
  await page.locator('#ed-library input[type=file]').setInputFiles(['Renne.glb', 'Traineau.glb', 'Luge.glb']
    .map(name => ({ name, mimeType: 'model/gltf-binary', buffer: makeCubeGlb() })));
  await expect(page.locator('#ed-status')).toContainText(/3 (modèles importés|models imported)/);
  const elements = await page.evaluate(() => window.__editor.doc.elements);
  expect(elements.map(item => item.model)).toEqual(['content/models/renne.glb', 'content/models/traineau.glb', 'content/models/luge.glb']);
  expect(new Set(elements.map(item => item.position.join())).size).toBe(3);
  expect(await page.evaluate(() => window.__editor.selectedItems.length)).toBe(3);
  await page.keyboard.press('Control+z');
  expect(await page.evaluate(() => window.__editor.doc.elements.length)).toBe(0);
});

test('les options de rendu, la palette et les préférences agissent sans modifier la scène', async ({ page }) => {
  test.setTimeout(240000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.request.post(`${origin}/__editor/scenes/studio`, {
    headers: { 'X-Winterlight-Editor': '1' }, data: { format: 1, id: 'studio', base: 'empty', label: { fr: 'Studio' } }
  });
  await page.goto(`${origin}/editor.html?scene=studio`);
  await expect(page.locator('#ed-status')).toContainText(/prête|ready/, { timeout: 120000 });
  const settings = () => page.evaluate(() => window.__editor.viewport.engine.settings);

  await page.locator('#ed-render-button').click();
  await page.locator('[data-preset=eco]').click();
  await expect.poll(async () => (await settings()).shadows).toBe(false);
  await page.locator('#ed-view-mode').selectOption('wire');
  await page.locator('#ed-pause').click();
  await expect.poll(() => page.evaluate(() => window.__editor.viewport.engine.running)).toBe(false);

  await page.keyboard.press('Control+k');
  await page.locator('.ed-palette-input').fill('preferences');
  await page.keyboard.press('Enter');
  await page.locator('[data-field=pref-theme] select').selectOption('snowlight');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'snowlight');
  // Suppr dans la boîte ouverte ne doit rien toucher dans la scène.
  await page.keyboard.press('Delete');
  await page.locator('.ed-prefs .primary').click();
  await expect(page.locator('.ed-dirty')).toBeHidden();
  expect(errors).toEqual([]);
});
