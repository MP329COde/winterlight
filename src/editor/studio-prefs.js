// Boîte « Paramètres » de l'éditeur : réglages rangés par catégories, avec recherche, raccourcis, export et import.
import { el, field } from './fields.js';
import { forgetPictures } from './thumbs.js';
import { resetWidths } from './shell.js';
import { createMarks } from './shapes.js';
import './studio-prefs.css';
import { t } from '../i18n.js';
import { ACCENTS, AI_DOCKS, CARD_SIZES, CORNERS, DEFAULT_PREFS, DENSITIES, FONTS, GRID_COLORS, LAYOUTS, MENU_SIZES, RUBRICS,
  SELECTION_COLORS, START_RUBRICS, START_SCENES, THEMES, TOOLBAR_LABELS, TOOLS, VIEWBAR_PLACES, sanitizePrefs } from './prefs.js';
import { DEFAULT_KEYS, KEY_ACTIONS, assignKey, usableKey } from './keymap.js';
import { POINTERS } from './pointer.js';

export const labelled = table => Object.fromEntries(Object.entries(table).map(([value, label]) => [value, t(label)]));
const numbers = (values, label) => ({ type: 'enum', values: Object.fromEntries(values.map(v => [v, label(v)])) });
const choice = table => ({ type: 'enum', values: labelled(table) });
const bool = { type: 'bool' };
const slider = (min, max, step, unit) => ({ type: 'number', min, max, step, unit });

// [catégorie, [titre de section, réglages]]
const pages = () => [
  ['general', 'Général', [
    ['Démarrage', [
      ['startScene', 'Scène ouverte au démarrage', choice(START_SCENES)],
      ['startRubric', 'Rubrique ouverte au démarrage', choice(START_RUBRICS)],
      ['startTool', 'Poignée au démarrage', choice(TOOLS)],
      ['startSnap', 'Aimantation activée au démarrage', bool],
      ['startAssistant', 'Assistant ouvert au démarrage', bool]]],
    ['Comportement', [
      ['confirmDelete', 'Demander avant de supprimer', bool],
      ['arrival', 'Animer la pose d’un objet', bool]]]]],
  ['look', 'Apparence', [
    ['Couleurs et style', [
      ['theme', 'Thème', choice(THEMES)],
      ['accent', 'Couleur d’accent', choice(ACCENTS)],
      ['corners', 'Angles', choice(CORNERS)],
      ['font', 'Police', choice(FONTS)]]],
    ['Lisibilité', [
      ['density', 'Densité', choice(DENSITIES)],
      ['textScale', 'Taille du texte', slider(.85, 1.3, .05, '×')],
      ['animations', 'Animations de l’interface', bool]]]]],
  ['layout', 'Disposition', [
    ['Menus', [
      ['menuSize', 'Taille des menus et boutons', choice(MENU_SIZES)],
      ['layout', 'Disposition des panneaux', choice(LAYOUTS)],
      ['toolbarLabels', 'Libellés de la barre', choice(TOOLBAR_LABELS)],
      ['viewbar', 'Place de la barre de la vue', choice(VIEWBAR_PLACES)],
      ['aiDock', 'Emplacement de l’assistant', choice(AI_DOCKS)]]],
    ['Panneaux', [
      ['showLeft', 'Bibliothèque et hiérarchie', bool],
      ['showRight', 'Inspecteur', bool],
      ['showHelp', 'Rappel des commandes dans la vue', bool],
      ['railLabels', 'Noms sous les icônes de la bande', bool]]]]],
  ['library', 'Bibliothèque', [
    ['Cartes', [
      ['cardSize', 'Taille des images', choice(CARD_SIZES)],
      ['swatches', 'Pastilles de couleur', bool],
      ['peek', 'Grand aperçu au survol', bool],
      ['peekDelay', 'Délai du grand aperçu', slider(100, 1500, 50, 'ms')]]]]],
  ['view', 'Vue 3D', [
    ['Navigation', [
      ['pointer', 'Pointeur', choice(POINTERS)],
      ['orbitSpeed', 'Vitesse de rotation', slider(.25, 2.5, .05, '×')],
      ['zoomSpeed', 'Vitesse du zoom', slider(.25, 2.5, .05, '×')],
      ['panSpeed', 'Vitesse de déplacement', slider(.25, 2.5, .05, '×')],
      ['damping', 'Mouvement amorti', bool],
      ['zoomToCursor', 'Zoomer vers le pointeur', bool],
      ['fov', 'Champ de vision de la vue libre (0 : scène)', slider(0, 90, 1, '°')]]],
    ['Repères', [
      ['floorGrid', 'Grille au sol', bool],
      ['gridStep', 'Pas de la grille', numbers([.1, .25, .5, 1], v => `${v} m`)],
      ['gridColor', 'Couleur de la grille', choice(GRID_COLORS)],
      ['gridOpacity', 'Opacité de la grille', slider(.05, .8, .01)],
      ['gizmoSize', 'Taille de la poignée', slider(.5, 1.6, .05, '×')],
      ['boxes', 'Contour de la sélection', bool],
      ['selectionColor', 'Couleur du contour', choice(SELECTION_COLORS)],
      ['cameraHelper', 'Repère de la caméra du précalcul', bool],
      ['guides', 'Lignes de composition (tiers)', bool],
      ['frame', 'Cadre de diffusion', numbers(['off', '16:9', '16:10', '21:9', '9:16'], v => (v === 'off' ? t('Aucun') : v))]]],
    ['Aimantation', [
      ['snapMove', 'Déplacement', numbers([0, .01, .05, .1, .25, .5, 1], v => (v ? `${v} m` : t('Selon la taille')))],
      ['snapRotate', 'Rotation', numbers([1, 5, 15, 45, 90], v => `${v}°`)],
      ['snapScale', 'Échelle', numbers([.01, .05, .1, .25], v => String(v))]]]]],
  ['keys', 'Raccourcis', []]
];

export function createPrefsDialog(root, getPrefs, onChange) {
  const body = el('div', { className: 'ed-prefs-body', tabIndex: -1 });
  const nav = el('nav', { className: 'ed-prefs-nav', ariaLabel: t('Catégories') });
  const search = el('input', { type: 'search', className: 'ed-prefs-search', placeholder: t('Chercher un réglage…'), ariaLabel: t('Chercher un réglage') });
  const reset = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Réinitialiser') });
  const exporter = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Exporter') });
  const importer = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Importer') });
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  const note = el('p', { className: 'ed-hint ed-prefs-note', role: 'status' });
  const close = el('button', { type: 'button', className: 'ed-button primary', textContent: t('Fermer') });
  const dialog = el('dialog', { className: 'ed-dialog ed-prefs', ariaLabel: t('Paramètres') },
    el('h2', { textContent: t('Paramètres') }), el('p', { className: 'ed-hint', textContent: t('Chaque choix s’applique aussitôt : regardez l’éditeur derrière ce volet.') }),
    el('div', { className: 'ed-prefs-main' }, el('div', { className: 'ed-prefs-side' }, search, nav), body), note,
    el('div', { className: 'ed-dialog-actions' }, reset, exporter, importer, file, close));
  root.append(dialog);
  let page = 'general';

  const change = patch => onChange({ ...getPrefs(), ...patch });
  const button = (text, onClick, props = {}) => el('button', { type: 'button', className: 'ed-button secondary', textContent: text, onclick: onClick, ...props });
  const section = (title, ...children) => el('section', { className: 'ed-section' }, el('h3', { textContent: t(title) }), ...children);

  function row([key, label, rule]) {
    const prefs = getPrefs();
    const node = field(`pref-${key}`, rule, key === 'accent' && !(prefs.accent in ACCENTS) ? undefined : prefs[key], {
      label,
      // Les listes renvoient du texte : la valeur reprend le type de la valeur par défaut.
      onCommit: value => change({ [key]: typeof DEFAULT_PREFS[key] === 'number' ? Number(value) : value })
    });
    node.dataset.search = `${t(label)} ${label}`.toLowerCase();
    if (key !== 'accent') return node;
    const custom = el('input', { type: 'color', value: prefs.accent || '#d9b66e', ariaLabel: t('Couleur libre') });
    custom.addEventListener('input', () => change({ accent: custom.value }));
    custom.addEventListener('change', render);
    node.append(el('span', { className: 'ed-prefs-custom' }, el('span', { textContent: t('Couleur libre') }), custom));
    return node;
  }

  function levels() {
    const level = el('div', { className: 'ed-prefs-level', role: 'group', ariaLabel: t('Niveau') }, ...[['simple', 'Simple', 'L’essentiel : ajouter, placer, enregistrer.'], ['advanced', 'Avancé', 'Ajoute les réglages fins et la structure.'], ['expert', 'Expert', 'Montre aussi les identifiants et l’export.']].map(([mode, label, help]) => {
      const source = root.querySelector(`[data-editor-mode="${mode}"]`);
      const node = el('button', { type: 'button', className: 'ed-prefs-choice' }, el('strong', { textContent: t(label) }), el('small', { textContent: t(help) }));
      node.setAttribute('aria-pressed', source?.getAttribute('aria-pressed') ?? 'false');
      node.addEventListener('click', () => { source?.click(); for (const other of level.children) other.setAttribute('aria-pressed', String(other === node)); });
      return node;
    }));
    return section('Niveau', level);
  }

  // Bande de gauche : afficher ou retirer chaque rubrique, et changer son rang.
  function rubrics() {
    const { railOrder, railHidden } = getPrefs();
    const move = (i, step) => { const order = [...railOrder]; [order[i], order[i + step]] = [order[i + step], order[i]]; change({ railOrder: order }); render(); };
    return section('Rubriques de la bande de gauche', el('ul', { className: 'ed-prefs-list' }, ...railOrder.map((id, i) => {
      const box = el('input', { type: 'checkbox', checked: !railHidden.includes(id), disabled: id === 'add' });
      box.addEventListener('change', () => change({ railHidden: box.checked ? getPrefs().railHidden.filter(other => other !== id) : [...getPrefs().railHidden, id] }));
      const name = t(RUBRICS[id]);
      return el('li', {}, el('label', {}, box, el('span', { textContent: name })),
        button('↑', () => move(i, -1), { disabled: !i, ariaLabel: `${t('Monter')} : ${name}`, title: t('Monter') }),
        button('↓', () => move(i, 1), { disabled: i === railOrder.length - 1, ariaLabel: `${t('Descendre')} : ${name}`, title: t('Descendre') }));
    })));
  }

  function shortcuts() {
    const rows = Object.entries(KEY_ACTIONS).map(([id, [label]]) => {
      const key = button(getPrefs().keys[id].toUpperCase(), () => { key.textContent = t('Touche ?'); key.dataset.waiting = 'true'; }, { className: 'ed-button secondary ed-prefs-key' });
      key.addEventListener('keydown', event => {
        if (!key.dataset.waiting || ['Shift', 'Control', 'Meta', 'Alt', 'Tab'].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        const pressed = event.key.toLowerCase();
        if (event.key !== 'Escape' && !usableKey(pressed)) { note.textContent = t('Cette touche ne peut pas servir de raccourci.'); return; }
        if (event.key !== 'Escape') change({ keys: assignKey(getPrefs().keys, id, pressed) });
        render(); body.querySelector(`[data-key="${id}"]`)?.focus();
      });
      key.addEventListener('blur', () => { if (key.dataset.waiting) { delete key.dataset.waiting; key.textContent = getPrefs().keys[id].toUpperCase(); } });
      key.dataset.key = id;
      const line = el('li', {}, el('span', { textContent: t(label) }), key);
      line.dataset.search = `${t(label)} ${label}`.toLowerCase();
      return line;
    });
    return section('Raccourcis à une touche', el('p', { className: 'ed-hint', textContent: t('Cliquez une touche puis tapez la nouvelle (Échap annule). Une touche déjà prise est échangée.') }),
      el('ul', { className: 'ed-prefs-list' }, ...rows), button(t('Touches d’origine'), () => { change({ keys: { ...DEFAULT_KEYS } }); render(); }));
  }

  function extras(id) {
    if (id === 'general') return [levels()];
    if (id === 'layout') return [rubrics(), section('Colonnes', button(t('Rétablir la largeur des colonnes'), () => { resetWidths(); note.textContent = t('Largeurs rétablies.'); }))];
    if (id === 'library') {
      const favorites = createMarks(localStorage, 'favorites'), count = favorites.list().length;
      return [section('Images et favoris',
        el('p', { className: 'ed-hint', textContent: t('{count} modèles en favori : cliquez l’étoile d’une carte pour en ajouter.', { count }) }),
        button(t('Vider les favoris'), () => { for (const key of favorites.list()) favorites.toggle(key); change({}); render(); }, { disabled: !count }),
        button(t('Refaire les vignettes'), async () => { await forgetPictures(); location.reload(); }))];
    }
    return [];
  }

  function render() {
    const query = search.value.trim().toLowerCase(), all = pages();
    nav.replaceChildren(...all.map(([id, label]) => {
      const node = el('button', { type: 'button', textContent: t(label), ariaPressed: String(!query && id === page) });
      node.dataset.page = id;
      node.addEventListener('click', () => { page = id; search.value = ''; render(); body.scrollTop = 0; nav.querySelector(`[data-page="${id}"]`).focus(); });
      return node;
    }));
    const build = ([id, , sections]) => [
      ...(id === 'general' && !query ? extras(id) : []),
      ...sections.map(([title, rows]) => section(title, ...rows.map(row))),
      ...(id === 'keys' ? [shortcuts()] : id === 'general' || query ? [] : extras(id))];
    body.replaceChildren(...(query ? all : all.filter(([id]) => id === page)).flatMap(build));
    if (!query) return;
    // Recherche : seules les lignes correspondantes restent, les sections vides disparaissent.
    for (const node of body.querySelectorAll('[data-search]')) node.hidden = !node.dataset.search.includes(query);
    for (const node of body.querySelectorAll('.ed-section')) node.hidden = !node.querySelector('[data-search]:not([hidden])');
    if (![...body.querySelectorAll('.ed-section')].some(node => !node.hidden)) body.append(el('p', { className: 'ed-hint', textContent: t('Aucun réglage trouvé.') }));
  }

  search.addEventListener('input', () => { render(); body.scrollTop = 0; });
  reset.addEventListener('click', () => { onChange(sanitizePrefs()); note.textContent = t('Réglages d’origine rétablis.'); render(); });
  exporter.addEventListener('click', () => {
    const data = { winterlight: 'editor-prefs', prefs: getPrefs(), favorites: createMarks(localStorage, 'favorites').list() };
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json' }));
    const link = el('a', { href: url, download: 'winterlight-reglages.json' });
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  importer.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const [picked] = file.files;
    file.value = '';
    if (!picked) return;
    try {
      const data = JSON.parse(await picked.text());
      if (data?.winterlight !== 'editor-prefs') throw new Error('format');
      const favorites = createMarks(localStorage, 'favorites');
      for (const key of Array.isArray(data.favorites) ? data.favorites : []) if (typeof key === 'string' && !favorites.has(key)) favorites.toggle(key);
      onChange(sanitizePrefs(data.prefs));
      note.textContent = t('Réglages importés.');
      render();
    } catch { note.textContent = t('Ce fichier n’est pas un export de réglages Winterlight.'); }
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  return {
    show(target) {
      if (document.querySelector('dialog[open]')) return;
      if (target) page = target;
      search.value = ''; note.textContent = '';
      render(); dialog.showModal();
    },
    refresh() { if (dialog.open) render(); }
  };
}
