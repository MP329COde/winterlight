// Page « Créer » : un éditeur de scène pour tout le monde. On choisit un décor, on ajoute des éléments en un clic
// (cadeau, bougie, bonhomme de neige…), on les place avec des curseurs, on règle chacun (couleurs, modèle, lumières…),
// et l'aperçu suit en direct. L'atelier « Modèles » enregistre des variantes réutilisables (localStorage, local), l'onglet
// « Scène » règle la caméra et l'ambiance. L'enregistrement passe par la commande native creation_save.
// La logique pure (historique, modèles, champs, erreurs, dispersion) est dans creator-logic.js ; ici : l'interface.
// Pour aller plus loin (hiérarchie, matériaux, précalcul), l'éditeur complet reste `npm run editor`.
import { featureReleased } from './release-gate.js';
import './creator-panel.css';
import { t } from './i18n.js';
import { ELEMENT_TYPES, NEW_SCENE_BASES, BASE_LABELS, SceneDataError, createSceneData, uniqueId, validateSceneData } from './scene-data.js';
import { registerScene, sceneData, customScenes, unregisterScene } from './scene-registry.js';
import { installed } from './library-runtime.js';
import { interiorModels } from './settings.js';
import { PARAM_LABELS, VALUE_LABELS } from './editor/fields.js';
import {
  CAMERA_CHOICES, MAX_ELEMENTS, SCENE_FIELDS, cameraChoiceOf, cameraForChoice, cleanParams, coerceParam, createHistory, createPresetStore,
  defaultParams, describeParams, duplicateElement, elementFromPreset, friendlyErrors, isDefaultParams, scatterElements,
  MOODS, STEP_CHOICES, createDraftStore, matchesQuery, moodOf, previewInterval, randomizeParams, readPrefs, writePrefs, startPosition } from './creator-logic.js';
import { icon } from './creator-icons.js';

// Éléments proposés (types de scene-data.js) avec un libellé simple ; l'intérieur et l'extérieur partagent la même palette.
const PALETTE = [
  ['gift', 'Cadeau'], ['candle', 'Bougie'], ['light', 'Lumière'], ['tree', 'Sapin décoré'],
  ['snowman', 'Bonhomme de neige'], ['santa', 'Père Noël'], ['lantern', 'Lanterne'], ['logpile', 'Tas de bûches'], ['sled', 'Luge'],
  ['snowdrift', 'Congère'], ['tracks', 'Traces dans la neige']
];
const SLIDERS = [
  ['x', 'Gauche ↔ droite', -6, 6, .05], ['z', 'Avant ↔ arrière', -8, 6, .05], ['y', 'Hauteur au-dessus du sol', 0, 4, .05],
  ['turn', 'Orientation', 0, 360, 1], ['size', 'Taille', .4, 2.5, .05]
];
// Valeurs absentes des libellés communs de l'éditeur, et réglages anciens qu'on ne propose pas au public.
const EXTRA_VALUE_LABELS = { candy: 'Sucre d’orge', forest: 'Forêt', ice: 'Glacé', sunset: 'Couchant', heritage: 'Ancien' };
const HIDDEN_PARAMS = { snowman: ['hat'] };
const TABS = [['elements', 'Éléments'], ['models', 'Modèles'], ['scene', 'Scène']];
const WORKSHOP_ID = 'apercu-modele';
const slug = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const clone = value => JSON.parse(JSON.stringify(value));
const decimals = step => Math.max(0, -Math.floor(Math.log10(step)));
const typeLabel = type => t(PALETTE.find(([key]) => key === type)?.[1] ?? ELEMENT_TYPES[type]?.label ?? type);

export function mountCreatorPanel({ $, native, escapeHtml, onPreview, onSaved }) {
  const root = $('creer-body');
  if (!root) return;
  const esc = value => escapeHtml(String(value));
  const storage = (() => { try { return globalThis.localStorage ?? null; } catch { return null; } })();
  const presets = createPresetStore(storage);
  const drafts = createDraftStore(storage);
  let prefs = readPrefs(storage), query = '', draftTimer = 0, previewTimer = 0, previewAt = 0;
  const history = createHistory();
  const treeModels = interiorModels.map(model => ({ id: model.id, label: model.label }));
  const fieldsFor = type => describeParams(type, {
    paramLabels: Object.fromEntries(Object.entries(PARAM_LABELS).map(([key, text]) => [key, t(text)])),
    valueLabels: Object.fromEntries(Object.entries({ ...EXTRA_VALUE_LABELS, ...VALUE_LABELS }).map(([key, text]) => [key, t(text)])), treeModels
  }).filter(field => !HIDDEN_PARAMS[type]?.includes(field.key)).map(field => ({ ...field, label: t(field.label), help: field.help ? t(field.help) : '',
    ...(field.options ? { options: field.options.map(option => ({ ...option, label: t(option.label) })) } : {}) }));

  let draft = null, existing = false, saving = false;
  let tab = 'elements', selected = null, statusText = '', errorLines = [], renamingPreset = null;
  let workshop = newWorkshop('tree');
  const scatterOptions = { count: 6, width: 3, depth: 3, seed: 1 };

  function newWorkshop(type, preset = null) {
    return { type, name: preset?.name ?? typeLabel(type), size: preset?.size ?? 1, params: preset ? cleanParams(type, preset.params) : defaultParams(type), editing: preset?.id ?? null };
  }
  const newDraft = base => ({ ...createSceneData({ id: 'ma-creation', base, label: t('Ma création') }), elements: [] });
  const newElement = type => ({
    id: type, type, name: typeLabel(type),
    position: startPosition(type), rotation: [0, 0, 0], scale: [1, 1, 1], params: defaultParams(type)
  });
  const selectedElement = () => draft?.elements.find(el => el.id === selected) ?? null;
  const takenIds = () => draft.elements.map(el => el.id);

  // --- Messages ---------------------------------------------------------------------------------------------------
  function say(text) {
    statusText = text;
    const line = root.querySelector('[data-status]');
    if (line) line.textContent = text;
  }
  function showErrors(lines) {
    errorLines = lines;
    const box = root.querySelector('[data-errors]');
    if (!box) return;
    box.hidden = !lines.length;
    box.innerHTML = lines.length ? `<strong>${t('Quelque chose ne va pas :')}</strong><ul>${lines.map(line => `<li>${esc(line)}</li>`).join('')}</ul>` : '';
  }
  function reportError(error, prefix) {
    if (error instanceof SceneDataError) showErrors(friendlyErrors(error.errors, draft?.elements ?? []).map(line => t(line)));
    else say(t('{prefix} : {message}', { prefix, message: String(error?.message ?? error) }));
  }

  // --- Aperçu -----------------------------------------------------------------------------------------------------
  // Scène à montrer : la création, plus (onglet Modèles) l'élément de l'atelier. Le nom reste libre pendant la saisie.
  function previewData() {
    const label = (draft.label?.fr ?? '').trim() || t('Ma création');
    const elements = [...draft.elements];
    if (tab === 'models') elements.push({ id: WORKSHOP_ID, type: workshop.type, name: workshop.name, position: startPosition(workshop.type), rotation: [0, 0, 0],
      scale: [workshop.size, workshop.size, workshop.size], params: workshop.params });
    return { ...draft, label: { ...draft.label, fr: label }, elements };
  }
  function preview() {
    if (!draft || previewTimer) return;
    const wait = previewAt + previewInterval(draft.elements.length) - performance.now();
    if (wait <= 0) { showPreview(); return; }
    previewTimer = setTimeout(showPreview, wait);
  }
  function showPreview() {
    clearTimeout(previewTimer); previewTimer = 0;
    if (!draft) return;
    previewAt = performance.now();
    try {
      const data = previewData();
      validateSceneData(data, { expectedId: draft.id });
      registerScene(data, { expectedId: draft.id });
      showErrors([]);
      onPreview?.(draft.id);
    } catch (error) { reportError(error, t('Aperçu impossible')); }
  }

  // --- Historique -------------------------------------------------------------------------------------------------
  const snapshot = () => ({ draft: clone(draft), selected });
  function syncHistoryButtons() {
    const undo = root.querySelector('[data-act=undo]'), redo = root.querySelector('[data-act=redo]');
    if (undo) undo.disabled = !history.canUndo;
    if (redo) redo.disabled = !history.canRedo;
  }
  // Toute modification passe par ici : l'état précédent est mémorisé (key : un geste continu ne compte que pour un pas).
  function mutate(change, { key = null, rerender = true, focus = null } = {}) {
    history.record(snapshot(), key);
    change();
    keepDraft();
    preview();
    if (rerender) render(focus); else syncHistoryButtons();
  }
  function restore(state, message) {
    if (!state) return;
    draft = state.draft;
    selected = draft.elements.some(el => el.id === state.selected) ? state.selected : (draft.elements[0]?.id ?? null);
    keepDraft(); preview(); render(null); say(message);
  }
  const undo = () => { if (draft && history.canUndo) restore(history.undo(snapshot()), t('Modification annulée.')); };
  const redo = () => { if (draft && history.canRedo) restore(history.redo(snapshot()), t('Modification rétablie.')); };

  // --- Rendu ------------------------------------------------------------------------------------------------------
  // Le focus survit aux reconstructions : on le retrouve par son attribut data-fk (ou celui demandé par l'action).
  // Après « Réinitialiser », la rubrique qui le contient reste ouverte pour que le bouton garde le focus.
  let askedFocus = null;
  function render(focusKey) {
    askedFocus = focusKey ?? null;
    const active = root.contains(document.activeElement) ? document.activeElement : null;
    const key = focusKey ?? active?.dataset?.fk ?? null;
    const caret = active && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
    if (draft) renderEditor(key); else renderChoice();
    applyPrefs();
    filterList();
    paintRanges();
    if (!key) return;
    let target = root.querySelector(`[data-fk="${key}"]`) ?? (focusKey ? root.querySelector('[data-fk]') : null);
    // Un bouton devenu inactif (Rétablir une fois la pile vide) ne peut plus garder le focus : on le confie à l'élément choisi.
    if (target?.disabled) target = root.querySelector('.creator-pick[aria-pressed=true]') ?? root.querySelector('[data-name]');
    if (!target) return;
    target.focus({ preventScroll: !focusKey });
    if (caret && target.dataset.fk === active?.dataset.fk && target.setSelectionRange) target.setSelectionRange(...caret);
  }

  // Remplissage doré de la piste des curseurs (même calcul que app.js, qui ne le refait qu'à la saisie).
  function paintRanges() {
    for (const input of root.querySelectorAll('input[type=range]')) {
      const min = Number(input.min || 0), max = Number(input.max || 100);
      input.style.setProperty('--p', `${((Number(input.value) - min) / (max - min || 1)) * 100}%`);
    }
  }

  // Préférences : classes sur la page (lues par creator-panel.css).
  function applyPrefs() {
    root.classList.toggle('no-help', !prefs.help);
    root.classList.toggle('is-compact', prefs.compact);
    root.closest('.creator-panel')?.classList.toggle('pin-preview', prefs.pinPreview);
  }
  function filterList() {
    for (const item of root.querySelectorAll('[data-search]')) item.hidden = !matchesQuery(query, item.dataset.search);
  }
  // Brouillon : écrit peu après chaque changement, et tout de suite quand la page se ferme.
  const flushDraft = () => { clearTimeout(draftTimer); draftTimer = 0; if (draft) drafts.save(draft, existing); };
  const keepDraft = () => { clearTimeout(draftTimer); draftTimer = setTimeout(flushDraft, 400); };
  const dropDraft = () => { clearTimeout(draftTimer); draftTimer = 0; drafts.clear(); };

  function prefsHtml() {
    const check = (key, label) => `<label class="creator-pref"><input type="checkbox" data-pref="${key}" data-fk="pref:${key}" ${prefs[key] ? 'checked' : ''}> ${t(label)}</label>`;
    return `<details class="creator-prefs"><summary data-fk="prefs">${t('Réglages de la page')}</summary><div class="creator-prefs-body">
      ${check('pinPreview', 'Garder l’aperçu visible')}${check('help', 'Afficher les explications')}${check('compact', 'Affichage compact')}
      <label class="creator-pref">${t('Précision du placement')}<select data-pref="step" data-fk="pref:step">${[['fine', 'Fine (1 cm)'], ['normal', 'Normale (5 cm)'], ['large', 'Large (25 cm)']].map(([value, label]) => `<option value="${value}" ${prefs.step === value ? 'selected' : ''}>${t(label)}</option>`).join('')}</select></label>
      <p class="hint">${t('Raccourcis : Ctrl+S enregistrer, Ctrl+D dupliquer, Alt+flèches déplacer l’élément choisi, double-clic sur un curseur pour sa valeur d’origine.')}</p></div></details>`;
  }

  function renderChoice() {
    const mine = customScenes().filter(data => installed.some(item => item.id === data.id && item.local));
    const kept = drafts.load(validateSceneData);
    root.innerHTML = `${kept ? `<div class="creator-resume"><div><strong>${t('Un brouillon vous attend')}</strong><span>${esc(kept.draft.label?.fr || t('Ma création'))} · ${t('{n} éléments', { n: kept.draft.elements.length })}</span></div>
      <button type="button" class="button primary" data-act="resume" data-fk="resume">${t('Reprendre')}</button>
      <button type="button" class="button secondary" data-act="discard" data-fk="discard">${t('Oublier')}</button></div>` : ''}<div class="creator-start">
      <label class="field">${t('Partir de')}<select data-base data-fk="base">${NEW_SCENE_BASES.map(base => `<option value="${base}">${esc(t(BASE_LABELS[base] ?? base))}</option>`).join('')}</select></label>
      <button type="button" class="button primary" data-act="new" data-fk="new">${t('Nouvelle création')}</button>
      ${native && featureReleased('editeur') ? `<button type="button" class="button secondary" data-act="studio" data-fk="studio">${t('Ouvrir l’éditeur complet')}</button>` : ''}</div>
      ${mine.length ? `<h3>${t('Mes créations')}</h3><ul class="library-list">${mine.map(data => `<li class="library-item"><div class="library-text"><strong>${esc(data.label?.fr || data.id)}</strong></div>
        <div class="library-actions"><button type="button" class="button secondary" data-act="edit" data-id="${esc(data.id)}" data-fk="edit:${esc(data.id)}">${t('Modifier')}</button></div></li>`).join('')}</ul>` : ''}
      <p class="hint">${native && !featureReleased('editeur') ? t('Les créations enregistrées rejoignent vos scènes.') : native ? t('Les créations enregistrées rejoignent vos scènes. L’éditeur complet ajoute les modèles 3D, les matériaux, les ateliers et le rendu vidéo.') : t('Les créations enregistrées rejoignent vos scènes. L’éditeur complet (matériaux, dispersion, précalcul) reste disponible dans le code source : npm run editor.')}</p>`;
  }

  function renderEditor(focusKey = null) {
    const name = draft.label?.fr ?? '';
    root.innerHTML = `<div class="creator-bar">
        <label class="field">${t('Nom de la création')}<input type="text" maxlength="60" data-name data-fk="name" value="${esc(name)}"></label>
        <div class="creator-actions" role="toolbar" aria-label="${esc(t('Actions'))}">
          <button type="button" class="button secondary" data-act="undo" data-fk="undo" aria-keyshortcuts="Control+Z" title="${esc(t('Annuler (Ctrl+Z)'))}" ${history.canUndo ? '' : 'disabled'}>${t('Annuler')}</button>
          <button type="button" class="button secondary" data-act="redo" data-fk="redo" aria-keyshortcuts="Control+Y" title="${esc(t('Rétablir (Ctrl+Y)'))}" ${history.canRedo ? '' : 'disabled'}>${t('Rétablir')}</button>
          <button type="button" class="button primary" data-act="save" data-fk="save">${native ? t('Enregistrer') : t('Enregistrer (application de bureau)')}</button>
          ${existing ? `<details class="creator-more-actions"><summary data-fk="more-actions">${t('Plus')}</summary><button type="button" class="button secondary" data-act="delete" data-fk="delete">${t('Supprimer')}</button></details>` : ''}
          <button type="button" class="button secondary" data-act="back" data-fk="back">${t('Retour')}</button></div></div>
      ${prefsHtml()}
      <p class="hint creator-status" data-status role="status">${esc(statusText)}</p>
      <div class="creator-errors" data-errors role="alert" ${errorLines.length ? '' : 'hidden'}>${errorLines.length ? `<strong>${t('Quelque chose ne va pas :')}</strong><ul>${errorLines.map(line => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}</div>
      <div class="creator-tabs" role="tablist" aria-label="${esc(t('Sections de l’éditeur'))}">${TABS.map(([id, label]) =>
        `<button type="button" role="tab" id="creator-tab-${id}" data-act="tab" data-tab="${id}" data-fk="tab:${id}" aria-selected="${tab === id}" aria-controls="creator-tabpanel" tabindex="${tab === id ? 0 : -1}">${t(label)}</button>`).join('')}</div>
      <div class="creator-tabpanel" id="creator-tabpanel" role="tabpanel" aria-labelledby="creator-tab-${tab}">${tab === 'elements' ? elementsHtml() : tab === 'models' ? modelsHtml() : sceneHtml()}</div>`;
  }

  // --- Champs générés -----------------------------------------------------------------------------------------------
  // scope : « el » (élément choisi), « ws » (atelier), « scene » (réglages de scène). Les attributs data-* servent aux écouteurs.
  function fieldHtml(field, value, scope, idBase) {
    const id = `${idBase}-${field.key}`, helpId = `${id}-help`;
    const help = field.help ? `<small class="creator-help" id="${helpId}">${esc(field.help)}</small>` : '';
    const attrs = `data-scope="${scope}" data-param="${esc(field.key)}" data-fk="${scope}:${esc(field.key)}" id="${id}" ${field.help ? `aria-describedby="${helpId}"` : ''}`;
    if (field.kind === 'bool') return `<div class="creator-field creator-check"><label for="${id}"><input type="checkbox" ${attrs} ${value ? 'checked' : ''}> ${esc(field.label)}</label>${help}</div>`;
    if (field.kind === 'enum') return `<div class="creator-field"><label for="${id}">${esc(field.label)}</label><select ${attrs}>${field.options.map(option =>
      `<option value="${esc(option.value)}" ${option.value === value ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}${field.options.some(o => o.value === value) ? '' : `<option value="${esc(value)}" selected>${esc(value)}</option>`}</select>${help}</div>`;
    if (field.kind === 'color') return `<div class="creator-field"><label for="${id}">${esc(field.label)}</label><span class="creator-color"><input type="color" ${attrs} value="${esc(value)}"><code>${esc(value)}</code></span>${help}</div>`;
    if (field.kind === 'set') return `<fieldset class="creator-field creator-set"><legend>${esc(field.label)}</legend>${field.options.map(option =>
      `<label><input type="checkbox" ${attrs.replace(`id="${id}"`, '').replace(`data-fk="${scope}:${esc(field.key)}"`, `data-fk="${scope}:${esc(field.key)}:${esc(option.value)}"`)} data-item="${esc(option.value)}" ${value?.includes(option.value) ? 'checked' : ''}> ${esc(option.label)}</label>`).join('')}${help}</fieldset>`;
    if (field.kind === 'colors') {
      const list = value ?? [], own = (extra, key) => attrs.replace(`id="${id}"`, extra).replace(`data-fk="${scope}:${esc(field.key)}"`, `data-fk="${scope}:${esc(field.key)}:${key}"`);
      return `<fieldset class="creator-field creator-set"><legend>${esc(field.label)}</legend><select ${own(`id="${id}"`, 'n')} data-count aria-label="${esc(t('Nombre de couleurs'))}">${Array.from({ length: 13 }, (_, n) =>
        `<option value="${n}" ${n === list.length ? 'selected' : ''}>${n}</option>`).join('')}</select>${list.map((hex, i) =>
        `<input type="color" ${own('', i)} data-index="${i}" value="${esc(hex)}" aria-label="${esc(t('Couleur {n}', { n: i + 1 }))}">`).join('')}${help}</fieldset>`;
    }
    const digits = decimals(field.step);
    return `<div class="creator-field"><label for="${id}">${esc(field.label)}</label><span class="creator-range"><input type="range" ${attrs} data-default="${field.default}" min="${field.min}" max="${field.max}" step="${field.step}" value="${value}">${numberHtml(id, field.label, field.min, field.max, field.step, Number(value).toFixed(digits))}</span>${help}</div>`;
  }
  // Saisie exacte à côté du curseur : elle recopie sa valeur dans le curseur, qui fait foi.
  const numberHtml = (id, label, min, max, step, value) =>
    `<input type="number" class="creator-number" data-for="${id}" data-fk="n:${id}" aria-label="${esc(t('{label} (valeur exacte)', { label }))}" min="${min}" max="${max}" step="${step}" value="${value}">`;
  const positionValue = (el, k) => ({ x: el.position[0], y: el.position[1], z: el.position[2], turn: el.rotation[1], size: el.scale[0] })[k];
  function sliderHtml([k, label, min, max, step], value, scope, idBase) {
    const id = `${idBase}-${k}`;
    const fine = k === 'x' || k === 'y' || k === 'z' ? STEP_CHOICES[prefs.step] : step;
    const shown = k === 'turn' ? Math.round(value) : Number(value).toFixed(2);
    return `<div class="creator-field"><label for="${id}">${t(label)}</label><span class="creator-range"><input type="range" id="${id}" data-scope="${scope}" data-pos="${k}" data-fk="${scope}-pos:${k}" data-default="${k === 'size' ? 1 : k === 'z' ? -.5 : 0}" min="${min}" max="${max}" step="${fine}" value="${value}">${numberHtml(id, t(label), min, max, fine, shown)}</span></div>`;
  }

  // --- Onglet Éléments ----------------------------------------------------------------------------------------------
  function elementsHtml() {
    const el = selectedElement(), list = presets.list();
    return `<h3>${t('Ajouter un élément')}</h3>
      <div class="creator-palette creator-cards" role="group" aria-label="${esc(t('Ajouter un élément'))}">${PALETTE.map(([type, label]) => `<button type="button" class="creator-card" data-act="add" data-type="${type}" data-fk="add:${type}">${icon(type)}<span>${t(label)}</span></button>`).join('')}</div>
      ${list.length ? `<h3>${t('Mes modèles')}</h3><div class="creator-palette" role="group" aria-label="${esc(t('Mes modèles'))}">${list.map(item =>
        `<button type="button" class="button secondary creator-preset" data-act="insert-preset" data-id="${esc(item.id)}" data-fk="insert:${esc(item.id)}" title="${esc(typeLabel(item.type))}">+ ${esc(item.name)}</button>`).join('')}</div>` : ''}
      <h3>${t('Éléments de la scène')} <span class="creator-count">(${draft.elements.length})</span></h3>
      ${draft.elements.length > 5 ? `<input type="search" class="creator-search" data-search-input data-fk="search" value="${esc(query)}" placeholder="${esc(t('Rechercher un élément…'))}" aria-label="${esc(t('Rechercher un élément…'))}">` : ''}
      <ul class="creator-list" aria-label="${esc(t('Éléments de la scène'))}">${draft.elements.map(item => `<li class="creator-item${item.id === selected ? ' is-selected' : ''}" data-search="${esc(`${item.name || item.id} ${typeLabel(item.type)}`)}">
        <button type="button" class="creator-pick" data-act="select" data-id="${esc(item.id)}" data-fk="pick:${esc(item.id)}" aria-pressed="${item.id === selected}">
          <span class="creator-pick-name">${esc(item.name || item.id)}</span><small>${esc(typeLabel(item.type))}</small></button>
        <details class="creator-item-actions"><summary data-fk="item-actions:${esc(item.id)}">${t('Actions')}</summary>
          <button type="button" class="button secondary" data-act="duplicate" data-id="${esc(item.id)}" data-fk="dup:${esc(item.id)}" aria-label="${esc(t('Dupliquer'))} ${esc(item.name || item.id)}">${t('Dupliquer')}</button>
          <button type="button" class="button secondary" data-act="remove" data-id="${esc(item.id)}" data-fk="rm:${esc(item.id)}" aria-label="${esc(t('Retirer'))} ${esc(item.name || item.id)}">${t('Retirer')}</button></details></li>`).join('')
        || `<li class="hint">${t('Aucun élément : ajoutez-en avec les boutons ci-dessus.')}</li>`}</ul>
      ${draft.elements.length ? `<p class="hint">${t('Cliquez sur un élément pour le régler. Flèches haut et bas pour parcourir la liste, Suppr pour retirer.')}</p>` : ''}
      ${el ? inspectorHtml(el) : ''}`;
  }

  function inspectorHtml(el) {
    const fields = fieldsFor(el.type), idBase = 'el';
    return `<section class="creator-inspector" aria-labelledby="creator-inspector-title">
      <h3 id="creator-inspector-title">${t('Réglages de')} <span data-inspector-name>${esc(el.name || el.id)}</span> <small>(${esc(typeLabel(el.type))})</small></h3>
      <div class="creator-field"><label for="el-name">${t('Nom de l’élément')}</label><input type="text" id="el-name" maxlength="80" data-el-name data-fk="el-name" value="${esc(el.name || '')}"></div>
      <fieldset class="creator-group"><legend>${t('Position')}</legend><div class="creator-sliders">${SLIDERS.map(slider => sliderHtml(slider, positionValue(el, slider[0]), 'el', idBase)).join('')}</div></fieldset>
      ${fields.length ? `<fieldset class="creator-group"><legend>${t('Aspect et réglages')}</legend><div class="creator-sliders">${fields.map(field => fieldHtml(field, el.params[field.key] ?? field.default, 'el', idBase)).join('')}</div></fieldset>` : ''}
      <div class="creator-actions">
        <button type="button" class="button secondary" data-act="shuffle" data-fk="shuffle">${t('Surprenez-moi')}</button>
        <button type="button" class="button secondary" data-act="to-preset" data-fk="to-preset">${t('Enregistrer comme modèle')}</button>
        <details class="creator-more-actions" ${askedFocus === 'reset' ? 'open' : ''}><summary data-fk="reset-more">${t('Autres réglages')}</summary>
          <button type="button" class="button secondary" data-act="reset" data-fk="reset" ${isDefaultParams(el.type, el.params) ? 'disabled' : ''}>${t('Réinitialiser')}</button></details></div>
      <details class="creator-scatter"><summary data-fk="scatter-summary">${t('Disperser des copies')}</summary>
        <p class="hint">${t('Ajoute des copies de cet élément, réparties au hasard dans un rectangle centré sur lui. Même nombre de graine, même résultat.')}</p>
        <div class="creator-sliders">${[['count', 'Nombre de copies', 1, 100], ['width', 'Largeur du rectangle (m)', .5, 20], ['depth', 'Profondeur du rectangle (m)', .5, 20], ['seed', 'Graine aléatoire', 0, 9999]].map(([k, label, min, max]) =>
          `<div class="creator-field"><label for="sc-${k}">${t(label)}</label><input type="number" id="sc-${k}" data-scatter="${k}" data-fk="sc:${k}" min="${min}" max="${max}" step="${k === 'width' || k === 'depth' ? .5 : 1}" value="${scatterOptions[k]}"></div>`).join('')}</div>
        <button type="button" class="button secondary" data-act="scatter" data-fk="scatter">${t('Disperser')}</button></details></section>`;
  }

  // --- Onglet Modèles (atelier) ---------------------------------------------------------------------------------------
  function modelsHtml() {
    const fields = fieldsFor(workshop.type), list = presets.list();
    return `<h3>${t('Atelier de modèles')}</h3>
      <p class="hint">${t('Créez une variante réutilisable d’un élément (un sapin avec ses couleurs et ses lumières, un style de cadeau…). Elle est enregistrée sur cet ordinateur seulement et s’insère dans toutes vos scènes. L’aperçu montre l’élément au centre du décor.')}</p>
      <div class="creator-sliders">
        <div class="creator-field"><label for="ws-type">${t('Élément de départ')}</label><select id="ws-type" data-ws-type data-fk="ws-type">${PALETTE.map(([type, label]) => `<option value="${type}" ${type === workshop.type ? 'selected' : ''}>${t(label)}</option>`).join('')}</select></div>
        <div class="creator-field"><label for="ws-name">${t('Nom du modèle')}</label><input type="text" id="ws-name" maxlength="40" data-ws-name data-fk="ws-name" value="${esc(workshop.name)}"></div>
        ${sliderHtml(SLIDERS[4], workshop.size, 'ws', 'ws')}</div>
      ${fields.length ? `<fieldset class="creator-group"><legend>${t('Aspect et réglages')}</legend><div class="creator-sliders">${fields.map(field => fieldHtml(field, workshop.params[field.key] ?? field.default, 'ws', 'ws')).join('')}</div></fieldset>` : ''}
      <div class="creator-actions">
        <button type="button" class="button primary" data-act="ws-save" data-fk="ws-save">${workshop.editing ? t('Mettre à jour le modèle') : t('Enregistrer le modèle')}</button>
        <button type="button" class="button secondary" data-act="ws-add" data-fk="ws-add">${t('Ajouter à la scène')}</button>
        <details class="creator-more-actions" ${askedFocus === 'ws-reset' ? 'open' : ''}><summary data-fk="ws-reset-more">${t('Autres réglages')}</summary>
          <button type="button" class="button secondary" data-act="ws-reset" data-fk="ws-reset" ${isDefaultParams(workshop.type, workshop.params) ? 'disabled' : ''}>${t('Réinitialiser')}</button></details></div>
      <h3>${t('Mes modèles')} <span class="creator-count">(${list.length})</span></h3>
      <ul class="creator-list" aria-label="${esc(t('Mes modèles'))}">${list.map(item => `<li class="creator-item creator-preset-item">${renamingPreset === item.id
        ? `<label class="creator-rename"><span class="sr-only">${t('Nouveau nom')}</span><input type="text" maxlength="40" data-preset-rename data-fk="preset-rename" value="${esc(item.name)}"></label>
           <button type="button" class="button primary" data-act="preset-rename-ok" data-id="${esc(item.id)}" data-fk="preset-rename-ok">${t('Valider')}</button>
           <button type="button" class="button secondary" data-act="preset-rename-cancel" data-fk="preset-rename-cancel">${t('Annuler')}</button>`
        : `<span class="creator-pick-name">${esc(item.name)} <small>${esc(typeLabel(item.type))}</small></span>
           <button type="button" class="button secondary" data-act="preset-insert" data-id="${esc(item.id)}" data-fk="pi:${esc(item.id)}" aria-label="${esc(t('Insérer dans la scène'))} ${esc(item.name)}">${t('Insérer')}</button>
           <button type="button" class="button secondary" data-act="preset-load" data-id="${esc(item.id)}" data-fk="pl:${esc(item.id)}" aria-label="${esc(t('Modifier'))} ${esc(item.name)}">${t('Modifier')}</button>
           <details class="creator-item-actions"><summary data-fk="preset-actions:${esc(item.id)}">${t('Plus')}</summary>
             <button type="button" class="button secondary" data-act="preset-rename" data-id="${esc(item.id)}" data-fk="pr:${esc(item.id)}" aria-label="${esc(t('Renommer'))} ${esc(item.name)}">${t('Renommer')}</button>
             <button type="button" class="button secondary" data-act="preset-delete" data-id="${esc(item.id)}" data-fk="pd:${esc(item.id)}" aria-label="${esc(t('Supprimer'))} ${esc(item.name)}">${t('Supprimer')}</button></details>`}</li>`).join('')
        || `<li class="hint">${t('Aucun modèle enregistré pour l’instant.')}</li>`}</ul>`;
  }

  // --- Onglet Scène --------------------------------------------------------------------------------------------------
  function sceneHtml() {
    const choice = cameraChoiceOf(draft.camera), settings = draft.settings ?? {};
    const fields = SCENE_FIELDS.map(field => ({ ...field, label: t(field.label), help: t(field.help),
      ...(field.options ? { options: field.options.map(([value, label]) => ({ value, label: t(label) })) } : {}) }));
    return `<h3>${t('Caméra')}</h3>
      <div class="creator-sliders"><div class="creator-field"><label for="cam-choice">${t('Angle de vue')}</label>
        <select id="cam-choice" data-camera data-fk="camera">${CAMERA_CHOICES.map(item => `<option value="${item.id}" ${item.id === choice ? 'selected' : ''}>${t(item.label)}</option>`).join('')}${choice === 'custom' ? `<option value="custom" selected>${t('Personnalisé')}</option>` : ''}</select>
        <small class="creator-help">${t('Choisissez où se place la caméra autour de la scène.')}</small></div>
        ${draft.camera ? `<div class="creator-field"><label for="cam-fov">${t('Champ de vision (°)')}</label><span class="creator-range"><input type="range" id="cam-fov" data-camera-fov data-fk="fov" min="10" max="100" step="1" value="${draft.camera.fov}"><output for="cam-fov">${draft.camera.fov}°</output></span>
          <small class="creator-help">${t('Petit : vue rapprochée. Grand : vue large.')}</small></div>` : ''}</div>
      <h3>${t('Ambiance')}</h3>
      <div class="creator-palette" role="group" aria-label="${esc(t('Ambiances en un clic'))}">${MOODS.map(mood => `<button type="button" class="creator-chip" data-act="mood" data-id="${mood.id}" data-fk="mood:${mood.id}" aria-pressed="${moodOf(settings) === mood.id}">${t(mood.label)}</button>`).join('')}</div>
      <div class="creator-sliders">${fields.map(field => fieldHtml(field, settings[field.key] ?? field.default, 'scene', 'sc')).join('')}</div>
      <div class="creator-actions"><button type="button" class="button secondary" data-act="scene-reset" data-fk="scene-reset" ${Object.keys(settings).length ? '' : 'disabled'}>${t('Réinitialiser les réglages')}</button></div>`;
  }

  // --- Actions ------------------------------------------------------------------------------------------------------
  const actions = {
    studio: () => import('./studio/native.js').then(module => module.openStudio()).catch(error => reportError(error, t('Ouverture impossible'))),
    new() { draft = newDraft(root.querySelector('[data-base]').value); existing = false; startEditor(); },
    edit(button) { draft = clone(sceneData(button.dataset.id)); existing = true; startEditor(); },
    back() { flushDraft(); if (!existing) unregisterScene(draft.id); draft = null; history.clear(); statusText = ''; errorLines = []; render('new'); },
    resume() {
      const kept = drafts.load(validateSceneData);
      if (!kept) { render('new'); return; }
      draft = kept.draft; existing = kept.existing; startEditor(); say(t('Brouillon repris.'));
    },
    discard() { dropDraft(); render('new'); },
    shuffle() {
      const el = selectedElement();
      if (!el) return;
      mutate(() => { el.params = randomizeParams(el.type, el.params); }, { focus: 'shuffle' });
      say(t('Nouvelle variante. Ctrl+Z pour revenir.'));
    },
    mood(button) {
      const mood = MOODS.find(item => item.id === button.dataset.id);
      if (mood) mutate(() => { draft.settings = { ...draft.settings, ...mood.settings }; }, { focus: `mood:${mood.id}` });
    },
    undo, redo, save,
    delete: remove,
    tab(button) { tab = button.dataset.tab; preview(); render(`tab:${tab}`); },
    add(button) {
      if (draft.elements.length >= MAX_ELEMENTS) { say(t('Limite de {n} éléments atteinte.', { n: MAX_ELEMENTS })); return; }
      const created = newElement(button.dataset.type);
      created.id = uniqueId(created.type, takenIds());
      mutate(() => { draft.elements.push(created); selected = created.id; }, { focus: `pick:${created.id}` });
      say(t('« {name} » ajouté. Réglez-le ci-dessous.', { name: created.name }));
    },
    'insert-preset'(button) { insertPreset(button.dataset.id); },
    select(button) { selected = button.dataset.id; render(`pick:${selected}`); },
    duplicate(button) {
      if (draft.elements.length >= MAX_ELEMENTS) { say(t('Limite de {n} éléments atteinte.', { n: MAX_ELEMENTS })); return; }
      const source = draft.elements.find(el => el.id === button.dataset.id);
      if (!source) return;
      const copy = duplicateElement(source, takenIds(), t('copie'));
      mutate(() => { draft.elements.splice(draft.elements.indexOf(source) + 1, 0, copy); selected = copy.id; }, { focus: `pick:${copy.id}` });
      say(t('« {name} » dupliqué.', { name: source.name || source.id }));
    },
    remove(button) { removeElement(button.dataset.id); },
    reset() {
      const el = selectedElement();
      if (!el) return;
      mutate(() => { el.params = defaultParams(el.type); }, { focus: 'reset' });
      say(t('Réglages de « {name} » remis par défaut.', { name: el.name || el.id }));
    },
    'to-preset'() {
      const el = selectedElement();
      if (!el) return;
      const saved = presets.save({ name: el.name || typeLabel(el.type), type: el.type, params: el.params, size: el.scale[0] });
      say(saved ? t('Modèle « {name} » enregistré : retrouvez-le dans « Mes modèles ».', { name: saved.name }) : t('Impossible d’enregistrer le modèle (liste pleine ou stockage indisponible).'));
      if (saved) render('to-preset');
    },
    scatter() {
      const el = selectedElement();
      if (!el) return;
      const copies = scatterElements(el, { ...scatterOptions, takenIds: takenIds() });
      if (!copies.length) { say(t('Limite de {n} éléments atteinte.', { n: MAX_ELEMENTS })); return; }
      mutate(() => { draft.elements.push(...copies); }, { focus: 'scatter' });
      say(t('{n} copies ajoutées.', { n: copies.length }));
      const details = root.querySelector('.creator-scatter');
      if (details) details.open = true;
    },
    'scene-reset'() { mutate(() => { draft.settings = {}; }, { focus: 'scene-reset' }); say(t('Réglages de la scène remis par défaut.')); },
    'ws-save'() {
      const saved = presets.save({ name: workshop.name, type: workshop.type, params: workshop.params, size: workshop.size });
      if (!saved) { say(workshop.name.trim() ? t('Impossible d’enregistrer le modèle (liste pleine ou stockage indisponible).') : t('Donnez un nom au modèle.')); return; }
      workshop.editing = saved.id;
      say(t('Modèle « {name} » enregistré. Il est disponible dans toutes vos scènes.', { name: saved.name }));
      render('ws-save');
    },
    'ws-add'() { insertPreset(null); },
    'ws-reset'() { workshop.params = defaultParams(workshop.type); preview(); render('ws-reset'); },
    'preset-insert'(button) { insertPreset(button.dataset.id); },
    'preset-load'(button) {
      const preset = presets.get(button.dataset.id);
      if (!preset) return;
      workshop = newWorkshop(preset.type, preset); preview(); render('ws-name');
      say(t('Modèle « {name} » chargé dans l’atelier.', { name: preset.name }));
    },
    'preset-rename'(button) { renamingPreset = button.dataset.id; render('preset-rename'); },
    'preset-rename-ok'(button) { commitPresetRename(button.dataset.id); },
    'preset-rename-cancel'() { const id = renamingPreset; renamingPreset = null; render(`pr:${id}`); },
    'preset-delete'(button) {
      const preset = presets.get(button.dataset.id);
      if (!preset) return;
      presets.remove(preset.id);
      if (workshop.editing === preset.id) workshop.editing = null;
      say(t('Modèle « {name} » supprimé.', { name: preset.name }));
      render('ws-type');
    }
  };

  function startEditor() {
    history.clear(); selected = draft.elements[0]?.id ?? null; tab = 'elements'; statusText = ''; errorLines = [];
    preview(); render('name');
  }
  function commitPresetRename(id) {
    const input = root.querySelector('[data-preset-rename]');
    if (!presets.rename(id, input?.value ?? '')) { say(t('Donnez un nom au modèle.')); return; }
    renamingPreset = null; say(t('Modèle renommé.')); render(`pr:${id}`);
  }
  // Insère un modèle (ou, sans id, l'élément de l'atelier) dans la scène.
  function insertPreset(id) {
    if (draft.elements.length >= MAX_ELEMENTS) { say(t('Limite de {n} éléments atteinte.', { n: MAX_ELEMENTS })); return; }
    const preset = id ? presets.get(id) : { type: workshop.type, name: workshop.name.trim() || typeLabel(workshop.type), size: workshop.size, params: workshop.params };
    if (!preset) return;
    const created = elementFromPreset(preset, takenIds());
    mutate(() => { draft.elements.push(created); selected = created.id; tab = 'elements'; }, { focus: `pick:${created.id}` });
    say(t('« {name} » inséré dans la scène.', { name: created.name }));
  }
  function removeElement(id) {
    const index = draft.elements.findIndex(el => el.id === id);
    if (index < 0) return;
    const name = draft.elements[index].name || id;
    const neighbour = draft.elements[index + 1] ?? draft.elements[index - 1];
    mutate(() => {
      draft.elements.splice(index, 1);
      if (selected === id) selected = (draft.elements[index] ?? draft.elements[index - 1])?.id ?? null;
    }, { focus: neighbour ? `pick:${neighbour.id}` : 'add:gift' });
    say(t('« {name} » retiré. Ctrl+Z pour annuler.', { name }));
  }

  async function save() {
    if (saving) return;
    const label = (draft.label?.fr ?? '').trim();
    if (!label) { say(t('Donnez un nom à votre création.')); root.querySelector('[data-name]')?.focus(); return; }
    if (!native) { say(t('L’enregistrement est disponible dans l’application de bureau.')); return; }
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
      showErrors([]);
      say(t('Enregistré. La création apparaît dans vos scènes au prochain démarrage.'));
      dropDraft(); existing = true; onSaved?.(data.id);
    } catch (error) { reportError(error, t('Enregistrement impossible')); }
    finally { saving = false; }
  }

  async function remove() {
    if (!native || !existing) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('library_remove', { id: draft.id });
      unregisterScene(draft.id); draft = null; dropDraft(); history.clear(); render('new');
    } catch (error) { reportError(error, t('Suppression impossible')); }
  }

  // --- Écouteurs (délégués : le contenu est reconstruit à chaque changement de structure) -----------------------------
  root.addEventListener('click', event => {
    const button = event.target.closest('button[data-act]');
    if (button && root.contains(button) && !button.disabled) actions[button.dataset.act]?.(button);
  });

  // Saisie continue (curseurs, couleurs, textes) : un geste = un pas d'historique ; sélecteurs et cases : événement change.
  function handleField(target, final) {
    const continuous = target.type === 'range' || target.type === 'color' || target.type === 'text' || target.type === 'number';
    if (final === continuous) return;
    const scope = target.dataset.scope, el = selectedElement();
    if (target.dataset.name !== undefined) {
      if (final) return;
      mutate(() => { draft.label = { ...draft.label, fr: target.value }; }, { key: 'name', rerender: false });
    } else if (target.dataset.elName !== undefined) {
      if (final || !el) return;
      mutate(() => { el.name = target.value; }, { key: `rename:${el.id}`, rerender: false });
      const pick = root.querySelector(`[data-act=select][data-id="${CSS.escape(el.id)}"] .creator-pick-name`);
      if (pick) pick.textContent = el.name || el.id;
      const title = root.querySelector('[data-inspector-name]');
      if (title) title.textContent = el.name || el.id;
    } else if (target.dataset.pos && scope === 'el' && el) {
      if (final) return;
      const k = target.dataset.pos, v = Number(target.value);
      mutate(() => {
        if (k === 'x') el.position[0] = v; else if (k === 'y') el.position[1] = v; else if (k === 'z') el.position[2] = v;
        else if (k === 'turn') el.rotation[1] = v; else el.scale = [v, v, v];
      }, { key: `${el.id}:pos:${k}`, rerender: false });
      showOutput(target, k === 'turn' ? `${v}°` : v.toFixed(2));
    } else if (target.dataset.pos && scope === 'ws') {
      if (final) return;
      workshop.size = Number(target.value); showOutput(target, workshop.size.toFixed(2)); preview();
    } else if (target.dataset.param) {
      const key = target.dataset.param;
      if (scope === 'scene') {
        const field = SCENE_FIELDS.find(item => item.key === key);
        if (!field) return;
        const raw = target.type === 'checkbox' ? target.checked : target.value;
        const value = field.kind === 'number' ? coerceParam({ kind: 'number', ...field }, raw)
          : field.kind === 'enum' ? (field.options.some(([v]) => v === raw) ? raw : undefined) : raw;
        if (value === undefined) return;
        mutate(() => { draft.settings = { ...draft.settings, [key]: value }; }, { key: `scene:${key}`, rerender: false });
        if (target.type === 'range') showOutput(target, Number(value).toFixed(decimals(field.step)));
        syncResetScene();
      } else {
        const owner = scope === 'ws' ? { type: workshop.type } : el;
        if (!owner) return;
        const field = fieldsFor(owner.type).find(item => item.key === key);
        if (!field) return;
        const current = (scope === 'ws' ? workshop.params : el.params)[key];
        let raw = target.type === 'checkbox' ? target.checked : target.value;
        if (field.kind === 'set') raw = target.checked ? [...current, target.dataset.item] : current.filter(item => item !== target.dataset.item);
        else if (field.kind === 'colors') raw = target.dataset.index !== undefined ? current.map((hex, i) => i === Number(target.dataset.index) ? target.value : hex)
          : Array.from({ length: Number(target.value) }, (_, i) => current[i] ?? current.at(-1) ?? '#ffd27a');
        const value = coerceParam(field, raw);
        if (value === undefined) return;
        const write = () => { (scope === 'ws' ? workshop.params : el.params)[key] = value; };
        const resized = target.dataset.count !== undefined;
        if (scope === 'ws') { write(); preview(); if (resized) render(); } else mutate(write, { key: `${el.id}:${key}`, rerender: resized });
        if (target.type === 'range') showOutput(target, Number(value).toFixed(decimals(field.step)));
        if (target.type === 'color' && target.nextElementSibling) target.nextElementSibling.textContent = value;
        const reset = root.querySelector('[data-act=reset]'), wsReset = root.querySelector('[data-act=ws-reset]');
        if (reset && scope === 'el') reset.disabled = isDefaultParams(el.type, el.params);
        if (wsReset && scope === 'ws') wsReset.disabled = isDefaultParams(workshop.type, workshop.params);
      }
    } else if (target.dataset.camera !== undefined) {
      if (!final) return;
      if (target.value === 'custom') return;
      mutate(() => { draft.camera = cameraForChoice(target.value); }, { focus: 'camera' });
    } else if (target.dataset.cameraFov !== undefined) {
      if (final) return;
      mutate(() => { draft.camera = { ...draft.camera, fov: Number(target.value) }; }, { key: 'camera:fov', rerender: false });
      const out = target.parentElement?.querySelector('output'); if (out) out.textContent = `${target.value}°`;
    } else if (target.dataset.wsType !== undefined) {
      if (!final) return;
      const previous = workshop.name === typeLabel(workshop.type);
      workshop = newWorkshop(target.value); if (!previous) workshop.name = root.querySelector('[data-ws-name]')?.value ?? workshop.name;
      preview(); render('ws-type');
    } else if (target.dataset.wsName !== undefined) {
      if (!final) workshop.name = target.value;
    } else if (target.dataset.scatter) {
      const field = target.dataset.scatter, number = Number(target.value);
      if (Number.isFinite(number)) scatterOptions[field] = Math.max(Number(target.min), Math.min(Number(target.max), number));
    }
  }
  const showOutput = (input, text) => { const out = input.parentElement?.querySelector('.creator-number'); if (out && out !== document.activeElement) out.value = parseFloat(text); };
  const syncResetScene = () => { const button = root.querySelector('[data-act=scene-reset]'); if (button) button.disabled = !Object.keys(draft.settings ?? {}).length; };
  // Valeur venant d'ailleurs que du glissement (saisie exacte, clavier, double-clic) : un pas d'historique à part.
  function setRange(input, value) {
    history.breakGesture();
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    history.breakGesture();
    paintRanges();
  }
  function setPref(target) {
    const key = target.dataset.pref;
    prefs = { ...prefs, [key]: key === 'step' ? target.value : target.checked };
    writePrefs(storage, prefs);
    if (key === 'step') { render(`pref:${key}`); root.querySelector('.creator-prefs').open = true; } else applyPrefs();
  }
  root.addEventListener('input', event => {
    const target = event.target;
    if (target.dataset.searchInput !== undefined) { query = target.value; filterList(); return; }
    if (draft && !target.dataset.for && !target.dataset.pref) handleField(target, false);
  });
  root.addEventListener('change', event => {
    const target = event.target;
    if (target.dataset.pref) { setPref(target); return; }
    if (target.dataset.for) {
      const range = document.getElementById(target.dataset.for), value = Number(target.value);
      if (!range) return;
      if (target.value === '' || !Number.isFinite(value)) { target.value = range.value; return; }
      setRange(range, value);
      target.value = range.value;
      return;
    }
    history.breakGesture(); if (draft) handleField(target, true);
  });
  root.addEventListener('dblclick', event => {
    const target = event.target;
    if (draft && target.type === 'range' && target.dataset.default !== undefined) setRange(target, target.dataset.default);
  });
  addEventListener('pagehide', () => { if (draftTimer) flushDraft(); });

  // Annuler / rétablir ; dans un champ de texte, Ctrl+Z reste celui du champ. Sans focus précis (corps de page), le raccourci
  // vaut tant que l'éditeur est affiché.
  function historyShortcut(event) {
    const typing = event.target.matches?.('input[type=text], input[type=number], textarea');
    if (!(event.ctrlKey || event.metaKey) || event.altKey || !draft || typing) return false;
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) { event.preventDefault(); undo(); return true; }
    if (key === 'y' || (key === 'z' && event.shiftKey)) { event.preventDefault(); redo(); return true; }
    return false;
  }
  document.addEventListener('keydown', event => {
    if ((event.target === document.body || event.target === document.documentElement) && root.offsetParent !== null) historyShortcut(event);
  });
  // Raccourcis d'édition : enregistrer, dupliquer, déplacer l'élément choisi.
  function editShortcut(event) {
    if (!draft) return false;
    const key = event.key.toLowerCase(), mod = event.ctrlKey || event.metaKey;
    if (mod && key === 's') { event.preventDefault(); save(); return true; }
    const el = selectedElement();
    if (!el || tab !== 'elements') return false;
    if (mod && key === 'd') { event.preventDefault(); actions.duplicate({ dataset: { id: el.id } }); return true; }
    const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [2, -1], ArrowDown: [2, 1] }[event.key];
    if (!event.altKey || !move) return false;
    event.preventDefault();
    const [axis, sign] = move, step = STEP_CHOICES[prefs.step], limit = axis === 0 ? [-6, 6] : [-8, 6];
    mutate(() => { el.position[axis] = Math.round(Math.max(limit[0], Math.min(limit[1], el.position[axis] + sign * step)) * 100) / 100; });
    return true;
  }
  root.addEventListener('keydown', event => {
    const target = event.target;
    if (editShortcut(event) || historyShortcut(event)) return;
    if (target.matches?.('[role=tab]')) {
      const tabs = [...root.querySelectorAll('[role=tab]')], index = tabs.indexOf(target);
      const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (next !== undefined) { event.preventDefault(); actions.tab(tabs[next]); }
    } else if (target.matches?.('.creator-pick')) {
      const picks = [...root.querySelectorAll('.creator-pick')], index = picks.indexOf(target);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const next = picks[Math.max(0, Math.min(picks.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))];
        if (next && next !== target) { selected = next.dataset.id; render(`pick:${selected}`); }
      } else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); removeElement(target.dataset.id); }
    } else if (target.matches?.('[data-preset-rename]')) {
      if (event.key === 'Enter') { event.preventDefault(); commitPresetRename(renamingPreset); }
      else if (event.key === 'Escape') { event.preventDefault(); actions['preset-rename-cancel'](); }
    } else if (event.key === 'Enter' && target.matches?.('[data-ws-name]')) { event.preventDefault(); actions['ws-save'](); }
  });

  render();
}
