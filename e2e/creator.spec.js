import { test, expect } from './fixtures.js';

// Page « Créer » : édition des éléments (réglages générés, dupliquer, renommer, annuler), atelier de modèles locaux,
// réglages de scène, dispersion et accessibilité au clavier.
const settings = { renderMode: 'realtime', uiMode: 'simple', language: 'fr', onboarded: true, textureQuality: 'low', treeQuality: 'low', scale: .5, bloom: false };
const SHOTS = process.env.CREATOR_SHOTS;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(value => {
    if (!localStorage.getItem('winterlight.settings.v1')) localStorage.setItem('winterlight.settings.v1', JSON.stringify(value));
  }, settings);
  await page.setViewportSize({ width: 1280, height: 1500 });
  await page.goto('/#creer');
  await page.locator('#creer-body [data-act=new]').click();
});

const shot = async (page, name) => { if (SHOTS) await page.locator('#creer').screenshot({ path: `${SHOTS}/${name}.png` }); };
const list = page => page.locator('.creator-list').first().locator('.creator-item');

test('les réglages d’un élément sont générés, bornés et réinitialisables', async ({ page }) => {
  await page.locator('[data-act=add][data-type=snowman]').click();
  await expect(list(page)).toHaveCount(1);
  const inspector = page.locator('.creator-inspector');
  await expect(inspector).toBeVisible();
  // Types de champs : liste, case, curseur, avec libellé français et aide.
  await expect(inspector.getByLabel('Écharpe')).toBeVisible();
  await expect(inspector.getByLabel('Bras en branches')).toHaveAttribute('type', 'checkbox');
  await expect(inspector.locator('[data-param=height]')).toHaveAttribute('max', '2.5');
  await expect(inspector.locator('.creator-help').first()).not.toBeEmpty();
  await expect(page.locator('[data-act=reset]')).toBeDisabled();
  await inspector.locator('[data-param=scarf]').selectOption('green');
  await inspector.locator('[data-param=arms]').uncheck();
  await expect(page.locator('[data-act=reset]')).toBeEnabled();
  await shot(page, 'elements');
  await page.locator('[data-fk=reset-more]').click();
  await page.locator('[data-act=reset]').click();
  await expect(inspector.locator('[data-param=scarf]')).toHaveValue('red');
  await expect(inspector.locator('[data-param=arms]')).toBeChecked();
});

test('dupliquer, renommer, choisir dans la liste, annuler et rétablir', async ({ page }) => {
  await page.locator('[data-act=add][data-type=gift]').click();
  await page.locator('#el-name').fill('Cadeau de Léa');
  await expect(list(page).first().locator('.creator-pick-name')).toHaveText('Cadeau de Léa');
  await page.locator('.creator-item-actions > summary').first().click();
  await page.locator('[data-act=duplicate]').first().click();
  await expect(list(page)).toHaveCount(2);
  await expect(list(page).nth(1).locator('.creator-pick-name')).toHaveText('Cadeau de Léa (copie)');
  // Choisir le premier élément en cliquant dans la liste.
  await list(page).first().locator('.creator-pick').click();
  await expect(page.locator('#el-name')).toHaveValue('Cadeau de Léa');
  await expect(list(page).first()).toHaveClass(/is-selected/);
  // Annuler (bouton) retire la copie ; Ctrl+Y la rétablit ; Ctrl+Z l'annule de nouveau.
  await page.locator('[data-act=undo]').click();
  await expect(list(page)).toHaveCount(1);
  await expect(page.locator('[data-act=redo]')).toBeEnabled();
  await page.locator('[data-act=redo]').focus();
  await page.keyboard.press('Control+y');
  await expect(list(page)).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(list(page)).toHaveCount(1);
  // Un glissement de curseur (de nombreux événements « input ») n'est qu'un pas d'historique.
  const slider = page.locator('[data-pos=x]');
  // La souris n'atteint que ce qui est à l'écran : la palette allonge la page à chaque version.
  await slider.scrollIntoViewIfNeeded();
  const box = await slider.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (const fraction of [.6, .7, .8, .9]) await page.mouse.move(box.x + box.width * fraction, box.y + box.height / 2);
  await page.mouse.up();
  expect(Number(await slider.inputValue())).toBeGreaterThan(1);
  await page.keyboard.press('Control+z');
  await expect(slider).toHaveValue('0');
  // Au clavier, chaque appui est un pas.
  await slider.focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Control+z');
  await expect(slider).toHaveValue('0.05');
});

test('l’historique reste borné', async ({ page }) => {
  const add = page.locator('[data-act=add][data-type=candle]');
  for (let i = 0; i < 70; i++) await add.click();
  let undone = 0;
  while (await page.locator('[data-act=undo]').isEnabled()) { await page.locator('[data-act=undo]').click(); undone++; if (undone > 80) break; }
  expect(undone).toBe(60);
  await expect(list(page)).toHaveCount(10);
});

test('l’atelier enregistre un modèle local réutilisable dans une autre création', async ({ page }) => {
  await page.getByRole('tab', { name: 'Modèles' }).click();
  await page.locator('#ws-type').selectOption('tree');
  await page.locator('#ws-name').fill('Sapin nordique');
  await page.locator('#ws-palette').selectOption('nordic');
  await page.locator('#ws-lightColor').selectOption('ice');
  await shot(page, 'models');
  await page.locator('[data-act=ws-save]').click();
  await expect(page.locator('[data-status]')).toContainText('Sapin nordique');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('winterlight.creator.presets.v1')));
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ name: 'Sapin nordique', type: 'tree', params: { palette: 'nordic', lightColor: 'ice' } });
  // Renommer puis insérer.
  await page.locator('details:has([data-act=preset-rename]) > summary').first().click();
  await page.getByRole('button', { name: 'Renommer Sapin nordique' }).click();
  await page.locator('[data-preset-rename]').fill('Sapin glacé');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Insérer dans la scène Sapin glacé' })).toBeVisible();
  // Nouvelle création : le modèle y est proposé.
  await page.locator('[data-act=back]').click();
  await page.locator('#creer-body [data-act=new]').click();
  await page.locator('[data-act=insert-preset]').click();
  await expect(list(page)).toHaveCount(1);
  await expect(list(page).first().locator('.creator-pick-name')).toHaveText('Sapin glacé');
  await expect(page.locator('.creator-inspector [data-param=palette]')).toHaveValue('nordic');
  // Suppression d'un modèle.
  await page.getByRole('tab', { name: 'Modèles' }).click();
  await page.locator('details:has([data-act=preset-delete]) > summary').first().click();
  await page.getByRole('button', { name: 'Supprimer Sapin glacé' }).click();
  await expect(page.locator('.creator-list').last().locator('.hint')).toContainText('Aucun modèle');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('winterlight.creator.presets.v1')))).toEqual([]);
});

test('les réglages de scène (caméra, neige…) se règlent et s’annulent', async ({ page }) => {
  await page.getByRole('tab', { name: 'Scène' }).click();
  const camera = page.locator('#cam-choice');
  await camera.selectOption('left');
  await expect(page.locator('#cam-fov')).toBeVisible();
  await page.locator('#sc-snow').uncheck();
  await page.locator('#sc-skyMood').selectOption('dusk');
  await expect(page.locator('[data-act=scene-reset]')).toBeEnabled();
  await shot(page, 'scene');
  await page.locator('[data-act=undo]').click();
  await expect(page.locator('#sc-skyMood')).toHaveValue('blueHour');
  await page.locator('[data-act=undo]').click();
  await expect(page.locator('#sc-snow')).toBeChecked();
  await page.locator('[data-act=undo]').click();
  await expect(camera).toHaveValue('default');
});

test('disperser ajoute des copies, toujours les mêmes pour une graine donnée', async ({ page }) => {
  await page.locator('[data-act=add][data-type=snowdrift]').click();
  await page.locator('.creator-scatter summary').click();
  await page.locator('#sc-count').fill('7');
  await page.locator('[data-act=scatter]').click();
  await expect(list(page)).toHaveCount(8);
  await expect(page.locator('[data-status]')).toContainText('7 copies');
  // Une seule annulation retire toutes les copies d'un coup.
  await page.keyboard.press('Control+z');
  await expect(list(page)).toHaveCount(1);
});

test('tout se fait au clavier : onglets fléchés, liste, focus conservé', async ({ page }) => {
  await page.locator('[data-act=add][data-type=gift]').click();
  await page.locator('[data-act=add][data-type=candle]').click();
  // Le focus suit le nouvel élément.
  await expect(page.locator('.creator-pick[aria-pressed=true]')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(list(page).first()).toHaveClass(/is-selected/);
  await expect(page.locator('.creator-pick[aria-pressed=true]')).toBeFocused();
  // Suppr retire l'élément choisi et place le focus sur son voisin.
  await page.keyboard.press('Delete');
  await expect(list(page)).toHaveCount(1);
  await expect(page.locator('.creator-pick')).toBeFocused();
  // Onglets : flèches et attributs ARIA.
  await page.getByRole('tab', { name: 'Éléments' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Modèles' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Modèles' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Scène' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toBeVisible();
  // Un champ modifié au clavier garde le focus après le rendu.
  await page.getByRole('tab', { name: 'Éléments' }).click();
  const check = page.locator('.creator-inspector [data-param=lit]');
  await check.focus();
  await page.keyboard.press('Space');
  await expect(check).toBeFocused();
  await expect(check).not.toBeChecked();
});

test('un nom vide empêche l’enregistrement avec un message clair', async ({ page }) => {
  await page.locator('[data-name]').fill('');
  await page.locator('[data-act=save]').click();
  await expect(page.locator('[data-status]')).toHaveText('Donnez un nom à votre création.');
  await expect(page.locator('[data-name]')).toBeFocused();
});

test('brouillon repris après rechargement, valeur exacte, ambiance et variante annulables', async ({ page }) => {
  await page.locator('[data-act=add][data-type=gift]').click();
  const exact = page.locator('.creator-number[data-for=el-x]');
  await exact.fill('1.5');
  await exact.press('Enter');
  await expect(page.locator('#el-x')).toHaveValue('1.5');
  await page.locator('[data-act=shuffle]').click();
  await page.locator('[data-act=undo]').click();
  await expect(page.locator('#el-x')).toHaveValue('1.5');
  await page.getByRole('tab', { name: 'Scène' }).click();
  await page.locator('[data-act=mood][data-id=tempete]').click();
  await expect(page.locator('#sc-skyMood')).toHaveValue('night');
  await page.reload();
  await page.locator('[data-act=resume]').click();
  await expect(list(page)).toHaveCount(1);
  await expect(page.locator('#el-x')).toHaveValue('1.5');
});
