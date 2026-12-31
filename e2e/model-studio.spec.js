import { test, expect } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { editorPlugin } from '../tools/editor-server.mjs';

// L'éditeur tourne sur son propre serveur, avec un dossier de contenu jetable.
let server, dir, origin;
test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'winterlight-studio-e2e-'));
  server = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-studio', logLevel: 'error', clearScreen: false,
    plugins: [editorPlugin({ dir })], server: { host: '127.0.0.1', port: 0, watch: { ignored: [`${dir}/**`] } } });
  await server.listen();
  origin = server.resolvedUrls.local[0].replace(/\/$/, '');
});
test.afterAll(async () => {
  await server?.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

const recipe = async id => JSON.parse(await readFile(join(dir, 'recipes', `${id}.json`), 'utf8'));

test('atelier 3D : créer depuis un modèle de départ, modifier, enregistrer, regrouper et placer', async ({ page }, info) => {
  test.setTimeout(480000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('winterlight.editor.mode', 'advanced'));
  await page.goto(`${origin}/editor.html?scene=fireplace`);
  await expect(page.locator('#ed-status')).toContainText(/prête|ready/, { timeout: 120000 });
  // La visite guidée et la fin du démarrage peuvent rouvrir une autre rubrique : on insiste.
  const card = page.locator('.lp-card[data-card="Objet à assembler"]');
  await expect(async () => {
    if (!await card.isVisible()) await page.locator('.ed-rail [data-rail=workshops]').click();
    await expect(card).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 120000 });
  // La carte ouvre la fenêtre et demande aussitôt le nom du nouvel objet.
  await card.click();
  const studio = page.locator('.te.me');

  await studio.locator('dialog input[name=label]').fill('Lanterne test');
  await studio.locator('dialog select[name=template]').selectOption('lantern');
  await studio.locator('dialog button[type=submit]').click();
  await expect(studio.locator('.te-title')).toHaveText('Lanterne test');
  await expect(studio.locator('.me-part')).toHaveCount(6);

  await studio.locator('[data-action=add-part]').click();
  await expect(studio.locator('.me-part')).toHaveCount(7);
  await studio.locator('[data-field=position-1]').fill('0.8');
  await studio.locator('[data-field=position-1]').press('Tab');
  await studio.locator('[data-action=save]').click();
  await expect(studio.locator('.te-status')).toContainText('lanterne-test.glb');
  expect((await recipe('lanterne-test')).parts[6].position[1]).toBe(0.8);
  expect(existsSync(join(dir, 'models', 'lanterne-test.glb'))).toBe(true);

  // Annuler puis rétablir le déplacement.
  await studio.locator('[data-action=undo]').click();
  await expect(studio.locator('[data-field=position-1]')).toHaveValue('0.15');
  await studio.locator('[data-action=redo]').click();
  await expect(studio.locator('[data-field=position-1]')).toHaveValue('0.8');
  await page.screenshot({ path: info.outputPath('atelier.png') });

  await page.locator('.ed-studio-objects > header button').click();
  await page.locator('.lp-card[data-card="Bibliothèques"]').click();
  const libraries = page.locator('.te.ml');
  await libraries.locator('[data-action=create]').click();
  await libraries.locator('dialog input[name=name]').fill('Mon Noël');
  await libraries.locator('dialog button[type=submit]').click();
  await libraries.locator('.ml-items input[type=checkbox]').first().check();
  await libraries.locator('[data-action=save]').click();
  await expect(libraries.locator('.te-status')).toContainText(/enregistrée|saved/);
  const download = page.waitForEvent('download');
  await libraries.locator('[data-action=export]').click();
  const packPath = await (await download).path();
  const pack = JSON.parse(await readFile(packPath, 'utf8'));
  expect(pack.files.map(file => file.path)).toEqual(['models/lanterne-test.glb', 'recipes/lanterne-test.json']);
  await page.screenshot({ path: info.outputPath('bibliotheques.png') });

  // Supprimer le regroupement puis le réimporter depuis le fichier exporté.
  await libraries.locator('[data-action=remove]').click();
  await libraries.locator('dialog button[type=submit]').click();
  await expect(libraries.locator('.te-row')).toHaveCount(0);
  await libraries.locator('input[type=file]').setInputFiles({ name: 'mon-noel.wlpack', mimeType: 'application/json', buffer: await readFile(packPath) });
  await libraries.locator('dialog button[type=submit]').click();
  await expect(libraries.locator('.te-title')).toHaveText('Mon Noël');

  // L'IA regarde un objet : l'image est rendue par la page de l'éditeur.
  const answer = await page.request.post(`${origin}/__editor/ai/tool`, {
    headers: { 'X-Winterlight-Editor': '1' }, data: { name: 'preview_model', args: { id: 'lanterne-test' } }
  });
  const preview = await answer.json();
  expect(preview.error).toBeUndefined();
  await info.attach('apercu-ia', { body: Buffer.from(preview.images[0].data, 'base64'), contentType: 'image/jpeg' });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(info.outputPath('apercu-ia.jpg'), Buffer.from(preview.images[0].data, 'base64'));

  await page.locator('.ws-item[data-id=objects]').click();
  await studio.locator('[data-action=place]').click();
  await expect(page.locator('#ed-hierarchy [data-element=lanterne-test]')).toHaveClass(/selected/, { timeout: 60000 });
  // L'objet est posé près du sol, pas sous la scène.
  expect(await page.evaluate(() => window.__editor.viewport.overlay.holder('lanterne-test').position.y)).toBeGreaterThan(-1);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: info.outputPath('scene.png') });
  expect(errors).toEqual([]);
});
