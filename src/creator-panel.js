// Page « Créer » : un éditeur de scène pour tout le monde. On choisit un décor, on ajoute des éléments en un clic
// (cadeau, bougie, bonhomme de neige…), on les place avec quatre curseurs, et l'aperçu suit en direct. L'enregistrement
// passe par la commande native creation_save : la création rejoint les scènes et se recharge au démarrage.
// Pour aller plus loin (hiérarchie, matériaux, dispersion, précalcul), l'éditeur complet reste `npm run editor`.
import { t } from './i18n.js';
import { ELEMENT_TYPES, NEW_SCENE_BASES, BASE_LABELS, createSceneData, uniqueId } from './scene-data.js';
import { registerScene, sceneData, customScenes, unregisterScene } from './scene-registry.js';
import { installed } from './library-runtime.js';

// Éléments proposés (types de scene-data.js) avec un libellé simple ; l'intérieur et l'extérieur partagent la même palette.
const PALETTE = [
  ['gift', 'Cadeau'], ['candle', 'Bougie'], ['light', 'Lumière'], ['tree', 'Sapin décoré'],
  ['snowman', 'Bonhomme de neige'], ['lantern', 'Lanterne'], ['logpile', 'Tas de bûches'], ['sled', 'Luge'],
  ['snowdrift', 'Congère'], ['tracks', 'Traces dans la neige']
];
const SLIDERS = [
  ['x', 'Gauche ↔ droite', -6, 6, .05, 0], ['z', 'Avant ↔ arrière', -8, 6, .05, 0],
  ['turn', 'Orientation', 0, 360, 1, 0], ['size', 'Taille', .4, 2.5, .05, 1]
];
const slug = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const clone = value => JSON.parse(JSON.stringify(value));

export function mountCreatorPanel({ $, native, escapeHtml, onPreview, onSaved }) {
  const root = $('creer-body');
  if (!root) return;
  let draft = null, existing = false, saving = false;

  const newDraft = base => ({ ...createSceneData({ id: 'ma-creation', base, label: t('Ma création') }), elements: [] });
  const element = type => ({
    id: type, type, name: t(PALETTE.find(([k]) => k === type)?.[1] ?? type),
    position: [0, 0, type === 'light' ? 1 : -.5], rotation: [0, 0, 0], scale: [1, 1, 1],
    params: clone(ELEMENT_TYPES[type]?.defaults ?? {})
  });
  const status = text => { const line = root.querySelector('[data-status]'); if (line) line.textContent = text; };

  // Aperçu : la scène est (ré)enregistrée sous son identifiant puis choisie comme scène courante.
  function preview() {
    try {
      registerScene({ ...draft, id: draft.id }, { expectedId: draft.id });
      onPreview?.(draft.id);
    } catch (error) { status(t('Aperçu impossible : {message}', { message: error.message })); }
  }

  function renderChoice() {
    const mine = customScenes().filter(data => installed.some(item => item.id === data.id && item.local));
    root.innerHTML = `<div class="creator-start">
      <label class="field">${t('Partir de')}<select data-base>${NEW_SCENE_BASES.map(base => `<option value="${base}">${escapeHtml(t(BASE_LABELS[base] ?? base))}</option>`).join('')}</select></label>
      <button type="button" class="button primary" data-new>${t('Nouvelle création')}</button></div>
      ${mine.length ? `<h3>${t('Mes créations')}</h3><ul class="library-list">${mine.map(data => `<li class="library-item"><div class="library-text"><strong>${escapeHtml(data.label?.fr || data.id)}</strong></div>
        <div class="library-actions"><button type="button" class="button secondary" data-edit="${escapeHtml(data.id)}">${t('Modifier')}</button></div></li>`).join('')}</ul>` : ''}
      <p class="hint">${t('Les créations enregistrées rejoignent vos scènes. L’éditeur complet (matériaux, dispersion, précalcul) reste disponible dans le code source : npm run editor.')}</p>`;
    root.querySelector('[data-new]').onclick = () => { draft = newDraft(root.querySelector('[data-base]').value); existing = false; renderEditor(); preview(); };
    root.querySelectorAll('[data-edit]').forEach(button => button.onclick = () => { draft = clone(sceneData(button.dataset.edit)); existing = true; renderEditor(); preview(); });
  }

  function renderEditor() {
    const name = draft.label?.fr ?? '';
    root.innerHTML = `<div class="creator-bar">
        <label class="field">${t('Nom de la création')}<input type="text" maxlength="60" data-name value="${escapeHtml(name)}"></label>
        <div class="creator-actions"><button type="button" class="button primary" data-save>${native ? t('Enregistrer') : t('Enregistrer (application de bureau)')}</button>
        ${existing ? `<button type="button" class="button secondary" data-delete>${t('Supprimer')}</button>` : ''}
        <button type="button" class="button secondary" data-back>${t('Retour')}</button></div></div>
      <p class="hint" data-status role="status"></p>
      <h3>${t('Ajouter un élément')}</h3>
      <div class="creator-palette">${PALETTE.map(([type, label]) => `<button type="button" class="button secondary" data-add="${type}">+ ${t(label)}</button>`).join('')}</div>
      <h3>${t('Éléments de la scène')}</h3>
      <ul class="creator-list">${draft.elements.map((el, i) => rowHtml(el, i)).join('') || `<li class="hint">${t('Aucun élément : ajoutez-en avec les boutons ci-dessus.')}</li>`}</ul>`;
    root.querySelector('[data-name]').oninput = event => { draft.label = { ...draft.label, fr: event.target.value }; };
    root.querySelector('[data-back]').onclick = () => { if (!existing) unregisterScene(draft.id); draft = null; renderChoice(); };
    root.querySelector('[data-save]').onclick = save;
    root.querySelector('[data-delete]')?.addEventListener('click', remove);
    root.querySelectorAll('[data-add]').forEach(button => button.onclick = () => {
      const type = button.dataset.add, created = element(type);
      created.id = uniqueId(type, draft.elements.map(el => el.id));
      draft.elements.push(created);
      renderEditor(); preview();
    });
    root.querySelectorAll('[data-row]').forEach(row => {
      const el = draft.elements[Number(row.dataset.row)];
      row.querySelectorAll('input[type=range]').forEach(input => input.oninput = () => {
        const v = Number(input.value);
        if (input.dataset.k === 'x') el.position[0] = v; else if (input.dataset.k === 'z') el.position[2] = v;
        else if (input.dataset.k === 'turn') el.rotation[1] = v; else el.scale = [v, v, v];
        input.nextElementSibling.textContent = input.dataset.k === 'turn' ? `${v}°` : v.toFixed(2);
        preview();
      });
      row.querySelector('[data-remove]').onclick = () => { draft.elements.splice(Number(row.dataset.row), 1); renderEditor(); preview(); };
    });
  }

  function rowHtml(el, i) {
    const value = { x: el.position[0], z: el.position[2], turn: el.rotation[1], size: el.scale[0] };
    return `<li class="creator-row" data-row="${i}"><div class="creator-row-head"><strong>${escapeHtml(el.name || el.id)}</strong>
      <button type="button" class="button secondary" data-remove aria-label="${escapeHtml(t('Retirer'))} ${escapeHtml(el.name || el.id)}">${t('Retirer')}</button></div>
      <div class="creator-sliders">${SLIDERS.map(([k, label, min, max, step]) => `<label class="field">${t(label)}
        <input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${value[k]}"><output>${k === 'turn' ? `${value[k]}°` : Number(value[k]).toFixed(2)}</output></label>`).join('')}</div></li>`;
  }

  async function save() {
    if (saving) return;
    const label = (draft.label?.fr ?? '').trim();
    if (!label) { status(t('Donnez un nom à votre création.')); return; }
    if (!native) { status(t('L’enregistrement est disponible dans l’application de bureau.')); return; }
    if (!existing) {
      const taken = new Set([...customScenes().map(data => data.id)]);
      const id = uniqueId(slug(label) || 'creation', taken);
      unregisterScene(draft.id); draft = { ...draft, id };
    }
    saving = true;
    try {
      const data = registerScene(draft, { expectedId: draft.id, silent: true });
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('creation_save', { id: data.id, name: label, scene: data });
      status(t('Enregistré. La création apparaît dans vos scènes au prochain démarrage.'));
      existing = true; onSaved?.(data.id);
    } catch (error) { status(t('Enregistrement impossible : {message}', { message: String(error?.message ?? error) })); }
    finally { saving = false; }
  }

  async function remove() {
    if (!native || !existing) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('library_remove', { id: draft.id });
      unregisterScene(draft.id); draft = null; renderChoice();
    } catch (error) { status(t('Suppression impossible : {message}', { message: String(error?.message ?? error) })); }
  }

  renderChoice();
}
