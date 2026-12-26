// Structure de la page de l'éditeur, raccourcis clavier, glisser-déposer et boîtes de dialogue.
import logoUrl from '../../Winterlight_design-systeme/assets/Logos/winterlight-mark.svg';
import { el } from './fields.js';
import { setIcon } from './icons.js';
import { mountHelp } from './help.js';
import { EDITOR_MODES, EDITOR_MODE_LABELS, EDITOR_MODE_HELP } from './modes.js';
import { t } from '../i18n.js';
import { isNative } from '../studio/native.js';
import { mountPhotoImport } from './photo-import.js';

const tool = (label, title, extra = {}) => el('button', { type: 'button', className: 'ed-tool', textContent: label, title, ...extra });

export function buildShell(root) {
  const ui = { root };
  ui.sceneSelect = el('select', { id: 'ed-scene', title: 'Scène éditée' });
  // Libellés longs et courts : la barre se compacte sur les fenêtres étroites (editor.css).
  const label = (long, short) => [el('span', { className: 'ed-long', textContent: long }), el('span', { className: 'ed-short', textContent: short })];
  ui.newScene = el('button', { type: 'button', className: 'ed-button secondary', id: 'ed-new', title: t('Créer un nouveau fond de scène') }, ...label(t('+ Nouveau fond'), t('+ Fond')));
  ui.importScene = el('button', { type: 'button', className: 'ed-button secondary', id: 'ed-import-scene', title: t('Importer une scène reconstruite (scene.json et ses modèles)'), textContent: t('Importer une scène') });
  ui.importSceneFiles = el('input', { type: 'file', accept: '.json,.glb,.gltf', multiple: true, hidden: true });
  // Reconstruction d'une photo (tous les niveaux) : le moteur est lancé par le serveur de l'éditeur, absent de l'application de bureau.
  ui.importPhoto = el('button', { type: 'button', className: 'ed-button secondary', id: 'ed-import-photo', title: t('Reconstruire une scène 3D à partir d’une photo'), textContent: t('Importer une photo'), hidden: isNative() });
  ui.undo = tool('', t('Annuler (Ctrl+Z)'), { id: 'ed-undo' });
  ui.redo = tool('', t('Rétablir (Ctrl+Maj+Z)'), { id: 'ed-redo' });
  setIcon(ui.undo, 'undo'); ui.undo.setAttribute('aria-label', t('Annuler'));
  setIcon(ui.redo, 'redo'); ui.redo.setAttribute('aria-label', t('Rétablir'));
  ui.modes = ['translate', 'rotate', 'scale'].map((mode, i) => {
    const button = tool(t(['Déplacer', 'Tourner', 'Échelle'][i]), `${t(['Déplacer', 'Tourner', 'Mettre à l’échelle'][i])} (${'WER'[i]})`, { className: 'ed-tool ed-mode' });
    button.dataset.mode = mode;
    return button;
  });
  ui.snap = tool(t('Aimanter'), t('Aimantation : pas adapté à la taille (1, 5 ou 25 cm), 15°'), { className: 'ed-tool ed-toggle', id: 'ed-snap' });
  ui.preview = el('button', { type: 'button', className: 'ed-tool ed-toggle', id: 'ed-preview', title: t('Voir la scène depuis sa caméra fixe du précalcul (P)') }, ...label(t('Caméra du précalcul'), t('Caméra fixe')));
  ui.compare = tool(t('Avant / après'), t('Affiche l’état enregistré tant que ce bouton est enfoncé (maintenir B : idem au clavier).'), { className: 'ed-tool ed-toggle', id: 'ed-compare' });
  ui.compare.dataset.level = 'advanced';
  ui.split = tool(t('Comparer en deux moitiés'), t('Avant à gauche, état courant à droite : glissez la ligne (lecture seule).'), { className: 'ed-tool ed-toggle', id: 'ed-split' });
  ui.split.dataset.level = 'advanced';
  ui.quality = el('select', { id: 'ed-quality', title: t('Qualité de l’aperçu') },
    el('option', { value: 'edit', textContent: t('Aperçu rapide') }), el('option', { value: 'final', textContent: t('Aperçu final') }));
  ui.helpButton = el('button', { type: 'button', className: 'ed-tool', id: 'ed-help-button', textContent: '?', title: t('Aide, raccourcis (?) et visite guidée (F1)'), ariaLabel: t('Aide') });
  ui.bake = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Précalculer'), id: 'ed-bake', title: t('Précalcule cette scène pour la livrer avec l’application') });
  ui.save = el('button', { type: 'button', className: 'ed-button primary', id: 'ed-save', title: t('Enregistrer (Ctrl+S)') }, t('Enregistrer'));
  ui.dirty = el('span', { className: 'ed-dirty', textContent: t('Modifications non enregistrées'), hidden: true });
  ui.canvas = el('canvas', { id: 'ed-canvas' });
  ui.library = el('div', { className: 'ed-panel-body', id: 'ed-library' });
  ui.hierarchy = el('div', { className: 'ed-panel-body', id: 'ed-hierarchy' });
  ui.inspector = el('div', { className: 'ed-panel-body', id: 'ed-inspector' });
  ui.status = el('p', { className: 'ed-status', id: 'ed-status', role: 'status' });
  ui.progressBar = el('span');
  ui.progressText = el('small', { textContent: t('Précalcul…') });
  ui.progress = el('div', { className: 'ed-progress', hidden: true }, el('div', { className: 'ed-progress-track' }, ui.progressBar), ui.progressText);
  ui.drop = el('div', { className: 'ed-drop', hidden: true }, el('strong', { textContent: t('Déposez vos modèles .glb / .gltf') }), el('span', { textContent: t('Ils seront copiés dans content/models/') }));
  ui.dialog = el('dialog', { className: 'ed-dialog' });
  ui.tabs = [['scene', 'Scène', 'Éditer la scène : placer, déplacer et régler les éléments'], ['trees', 'Atelier des modèles', 'Atelier des modèles (touche M) : sapins, cheminée, bougies, sols, murs, plinthes… créés et modifiés sans code'], ['trace', 'Tracé photo', 'Reconstruire une scène d’après une photo : tracer les éléments, construire, comparer']].map(([tab, label, title]) => {
    const button = tool(t(label), t(title), { className: 'ed-tool ed-tab' });
    button.dataset.tab = tab;
    return button;
  });
  ui.trees = el('section', { className: 'ed-trees', hidden: true });
  // Sélecteur de niveau (Simple / Avancé / Expert) et son aide courte ; le niveau des contrôles est en data-level.
  ui.modeButtons = EDITOR_MODES.map(mode => {
    const button = tool(t(EDITOR_MODE_LABELS[mode]), t(EDITOR_MODE_HELP[mode]), { className: 'ed-tool ed-level-mode' });
    button.dataset.editorMode = mode;
    return button;
  });
  ui.modeHelp = el('small', { className: 'ed-mode-help', id: 'ed-mode-help' });
  ui.exportJson = el('button', { type: 'button', className: 'ed-button secondary', id: 'ed-export', textContent: t('Exporter le JSON'), title: t('Télécharge le fichier JSON de la scène éditée') });
  ui.tabs[1].dataset.level = 'advanced';
  // En mode Simple, lien discret vers l’atelier (il passe en Avancé) ; masqué dès le mode Avancé.
  ui.moreModels = el('button', { type: 'button', className: 'ed-link ed-more-models', textContent: t('Plus de modèles…'), title: t('Ouvrir l’atelier des modèles (passe en mode Avancé)') });
  ui.moreModels.dataset.level = 'simple';
  Object.assign(ui.newScene.dataset, { level: 'advanced' });
  Object.assign(ui.importScene.dataset, { level: 'advanced' });
  ui.modes.forEach((button, i) => { button.dataset.level = i === 0 ? 'simple' : 'advanced'; });
  Object.assign(ui.snap.dataset, { level: 'advanced' }); Object.assign(ui.preview.dataset, { level: 'advanced' });
  Object.assign(ui.quality.dataset, { level: 'advanced' }); Object.assign(ui.bake.dataset, { level: 'advanced' });
  Object.assign(ui.exportJson.dataset, { level: 'expert' });
  // Icônes et libellés : le libellé disparaît quand la fenêtre est étroite, l’info-bulle reste.
  const decorate = (node, name, text, short) => {
    setIcon(node, name, text);
    node.setAttribute('aria-label', text);
    if (short) node.querySelector('.wl-label').replaceChildren(...label(text, short));
  };
  ui.modes.forEach((button, i) => decorate(button, ['move', 'rotate', 'scale'][i], button.textContent));
  decorate(ui.newScene, 'plus', t('+ Nouveau fond').replace(/^\+\s*/, ''), t('+ Fond').replace(/^\+\s*/, ''));
  decorate(ui.snap, 'magnet', t('Aimanter'));
  decorate(ui.preview, 'camera', t('Caméra du précalcul'), t('Caméra fixe'));
  decorate(ui.compare, 'history', t('Avant / après'));
  decorate(ui.split, 'split', t('Comparer en deux moitiés'));
  decorate(ui.bake, 'flame', t('Précalculer'));
  decorate(ui.exportJson, 'braces', t('Exporter le JSON'));
  decorate(ui.save, 'save', t('Enregistrer'));
  setIcon(ui.helpButton, 'help');
  decorate(ui.tabs[0], 'tree', ui.tabs[0].textContent);
  decorate(ui.tabs[1], 'cube', ui.tabs[1].textContent);
  decorate(ui.tabs[2], 'camera', ui.tabs[2].textContent);

  ui.help = el('p', { className: 'ed-help', textContent: t('Clic : sélectionner · Glisser : tourner · Clic droit : déplacer la vue · Molette : zoom · F : cadrer · Suppr : effacer') });

  root.className = 'ed';
  const leftSplit = splitter('ed-left', 'Largeur de la bibliothèque et de la hiérarchie', 1);
  const rightSplit = splitter('ed-right', 'Largeur de l’inspecteur', -1);
  root.append(
    el('header', { className: 'ed-top' },
      el('div', { className: 'ed-brand' }, el('img', { src: logoUrl, alt: '' }), el('span', { className: 'ed-brand-text' }, el('strong', { textContent: 'Winterlight' }), ' ', el('em', { textContent: 'Éditeur' }))),
      el('div', { className: 'ed-group ed-segment ed-tabs' }, ...ui.tabs), ui.moreModels,
      el('div', { className: 'ed-group' }, ui.sceneSelect, ui.newScene, ui.importScene, ui.importSceneFiles, ui.importPhoto),
      el('div', { className: 'ed-group' }, ui.undo, ui.redo),
      el('div', { className: 'ed-group ed-segment ed-transform' }, ...ui.modes),
      el('div', { className: 'ed-group ed-tools' }, ui.snap, ui.preview, ui.compare, ui.split, ui.quality),
      el('div', { className: 'ed-spacer' }),
      el('div', { className: 'ed-actions-top' },
        ui.helpButton, ui.exportJson, ui.bake, ui.save)),
    el('aside', { className: 'ed-left' },
      el('div', { className: 'ed-panel' }, el('p', { className: 'ed-eyebrow', textContent: t('BIBLIOTHÈQUE') }), ui.library),
      el('div', { className: 'ed-panel grow' }, el('p', { className: 'ed-eyebrow', textContent: t('HIÉRARCHIE') }), ui.hierarchy), leftSplit),
    el('main', { className: 'ed-view' }, ui.canvas, ui.drop, ui.dirty, ui.help, ui.progress),
    el('aside', { className: 'ed-right' }, el('div', { className: 'ed-panel grow' }, el('p', { className: 'ed-eyebrow', textContent: t('INSPECTEUR') }), ui.inspector), rightSplit),
    ui.trees,
    el('footer', { className: 'ed-foot' }, ui.status,
      el('div', { className: 'ed-mode-wrap' }, el('div', { className: 'ed-group ed-segment ed-level-modes', role: 'group', 'aria-label': t('Niveau d’affichage') }, ...ui.modeButtons), ui.modeHelp)),
    ui.dialog);

  // Ateliers de l'onglet Modèles : séparateurs posés sur chaque grille .te dès qu'elle apparaît.
  new MutationObserver(() => {
    for (const grid of ui.trees.querySelectorAll('.te')) {
      if (grid.querySelector(':scope > .ed-split')) continue;
      grid.append(splitter('te-side', 'Largeur de la liste des modèles', 1, '.te-side'),
        splitter('te-insp', 'Largeur des paramètres', -1, '.te-inspector'));
      if (!grid.classList.contains('ce')) grid.append(splitter('te-shape', 'Largeur de la silhouette', -1, '.te-shape'));
    }
  }).observe(ui.trees, { childList: true, subtree: true });

  ui.helpPanel = mountHelp(ui);
  ui.helpButton.addEventListener('click', () => ui.helpPanel.open());

  ui.bind = ed => {
    // Visite guidée au premier lancement, une fois la scène chargée (hiérarchie remplie).
    const waitForScene = (tries = 0) => {
      if (ui.hierarchy.childElementCount) setTimeout(() => ui.helpPanel.startIfFirstRun(), 700);
      else if (tries < 120) setTimeout(() => waitForScene(tries + 1), 500);
    };
    waitForScene();
      ui.tabs.forEach(button => button.addEventListener('click', () => ed.setTab(button.dataset.tab)));
      ui.tabs[0].setAttribute('aria-pressed', 'true');
    ui.sceneSelect.addEventListener('change', () => ed.loadScene(ui.sceneSelect.value));
    ui.newScene.addEventListener('click', () => ed.newScene());
    ui.importScene.addEventListener('click', () => ui.importSceneFiles.click());
    ui.importSceneFiles.addEventListener('change', () => { ed.importReconstruction([...ui.importSceneFiles.files]); ui.importSceneFiles.value = ''; });
    if (!isNative()) mountPhotoImport(ed, ui);
    ui.undo.addEventListener('click', () => ed.undo());
    ui.redo.addEventListener('click', () => ed.redo());
    const setMode = mode => {
      ed.viewport.setMode(mode);
      ui.modes.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    };
    ui.modes.forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
    ui.modes[0].setAttribute('aria-pressed', 'true');
    ui.snap.setAttribute('aria-pressed', 'false');
    ui.snap.addEventListener('click', () => {
      const on = ui.snap.getAttribute('aria-pressed') !== 'true';
      ui.snap.setAttribute('aria-pressed', String(on)); ed.viewport.setSnap(on);
    });
    ui.preview.setAttribute('aria-pressed', 'false');
    const togglePreview = () => {
      const on = ui.preview.getAttribute('aria-pressed') !== 'true';
      ui.preview.setAttribute('aria-pressed', String(on)); ed.setPreview(on);
    };
    ui.preview.addEventListener('click', togglePreview);
    ui.quality.addEventListener('change', () => ed.setQuality(ui.quality.value));
    ui.save.addEventListener('click', () => ed.save());
    ui.bake.addEventListener('click', () => ed.bake());

    window.addEventListener('keydown', event => {
      const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName) || !!document.querySelector('dialog[open]');
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 's') { event.preventDefault(); if (ed.tab === 'trees') ed.activeModels?.save(); else ed.save(); return; }
      if (!mod && !typing && event.key.toLowerCase() === 'm') { event.preventDefault(); if (ui.root.dataset.mode === 'simple') ui.moreModels.click(); else ed.setTab(ed.tab === 'trees' ? 'scene' : 'trees'); return; }
      if (ed.tab !== 'scene') return;
      if (typing) return;
      if (mod && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) ed.redo(); else ed.undo(); return; }
      if (mod && event.key.toLowerCase() === 'y') { event.preventDefault(); ed.redo(); return; }
      if (mod && event.key.toLowerCase() === 'd') { event.preventDefault(); ed.duplicate(); return; }
      if (mod) return;
      const key = event.key.toLowerCase();
      if (key === 'w') setMode('translate');
      else if (key === 'e') setMode('rotate');
      else if (key === 'r') setMode('scale');
      else if (key === 'f') ed.viewport.focus();
      else if (key === 'p') togglePreview();
      else if (key === 'escape') ed.select(null);
      else if (key === 'delete' || key === 'backspace') { event.preventDefault(); ed.deleteSelection(); }
    });
    window.addEventListener('beforeunload', event => { if (ed.dirty || ed.trees?.dirty || ed.components?.dirty) { event.preventDefault(); event.returnValue = ''; } });

    // Glisser-déposer de modèles glTF sur la vue.
    const view = ui.canvas.parentElement;
    let depth = 0;
    view.addEventListener('dragenter', event => { if (event.dataTransfer?.types.includes('Files')) { depth++; ui.drop.hidden = false; } });
    view.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) ui.drop.hidden = true; });
    view.addEventListener('dragover', event => event.preventDefault());
    view.addEventListener('drop', event => {
      event.preventDefault(); depth = 0; ui.drop.hidden = true;
      ed.importModels(event.dataTransfer?.files ?? []);
    });
  };
  return ui;
}

// Colonnes redimensionnables : la largeur choisie est une variable CSS sur <html> (bornée par
// editor.css selon la fenêtre) et mémorisée dans localStorage. Double-clic : largeur par défaut.
const LAYOUT_KEY = 'winterlight.editor.layout';
const SPLIT_MIN = { 'ed-left': 200, 'ed-right': 260, 'te-side': 200, 'te-insp': 260, 'te-shape': 200 };
// Part maximale de la fenêtre : mêmes bornes que les min(…, Nvw) d'editor.css et tree-editor.css.
const SPLIT_MAX = { 'ed-left': .30, 'ed-right': .36, 'te-side': .28, 'te-insp': .32, 'te-shape': .24 };
const readLayout = () => { try { return JSON.parse(localStorage.getItem(LAYOUT_KEY)) ?? {}; } catch { return {}; } };
const layout = readLayout();
for (const [name, width] of Object.entries(layout)) {
  if (SPLIT_MIN[name] && Number.isFinite(width)) document.documentElement.style.setProperty(`--${name}`, `${width}px`);
}
function storeWidth(name, width) {
  if (width == null) { delete layout[name]; document.documentElement.style.removeProperty(`--${name}`); }
  else { layout[name] = Math.round(width); document.documentElement.style.setProperty(`--${name}`, `${layout[name]}px`); }
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); } catch { /* stockage indisponible : réglage non mémorisé */ }
}

function splitter(name, label, direction, panelSelector) {
  const handle = el('div', { className: 'ed-split', title: `${label} : glisser pour ajuster, double-clic pour rétablir`, tabIndex: 0 });
  handle.dataset.split = name;
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-label', label);
  // +1 si la poignée est au bord droit du panneau, -1 au bord gauche.
  const sense = host => {
    const box = host.getBoundingClientRect(), at = handle.getBoundingClientRect();
    return box.width ? (at.left > box.left + box.width / 2 ? 1 : -1) : direction;
  };
  const panel = () => panelSelector ? handle.parentElement?.querySelector(panelSelector) : handle.parentElement;
  const resize = width => {
    // Le centre (vue 3D) garde au moins 320 px ; la feuille de style borne aussi selon la fenêtre.
    const host = panel(); if (!host) return;
    const grid = host.parentElement.getBoundingClientRect();
    // Largeur des autres colonnes latérales (deux panneaux empilés comptent pour une colonne).
    const hostLeft = Math.round(host.getBoundingClientRect().left), columns = new Map();
    for (const child of host.parentElement.children) {
      if (child === host || !child.offsetWidth || !child.matches('.ed-left, .ed-right, .te-side, .te-inspector, .te-shape')) continue;
      const left = Math.round(child.getBoundingClientRect().left);
      if (left !== hostLeft) columns.set(left, child.offsetWidth);
    }
    const others = [...columns.values()].reduce((sum, width) => sum + width, 0);
    const max = Math.max(SPLIT_MIN[name], Math.min(grid.width - others - 320, innerWidth * SPLIT_MAX[name]));
    storeWidth(name, Math.min(max, Math.max(SPLIT_MIN[name], width)));
  };
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    const host = panel(); if (!host) return;
    const startX = event.clientX, startWidth = host.getBoundingClientRect().width, way = sense(host);
    handle.setPointerCapture(event.pointerId);
    document.body.classList.add('ed-resizing');
    const move = moveEvent => resize(startWidth + way * (moveEvent.clientX - startX));
    const end = () => {
      document.body.classList.remove('ed-resizing');
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  });
  handle.addEventListener('dblclick', () => storeWidth(name, null));
  handle.addEventListener('keydown', event => {
    const step = event.shiftKey ? 64 : 16;
    const delta = { ArrowLeft: -step, ArrowRight: step }[event.key];
    if (event.key === 'Home' || event.key === 'Enter') { event.preventDefault(); storeWidth(name, null); return; }
    if (!delta) return;
    event.preventDefault();
    const host = panel(); if (host) resize(host.getBoundingClientRect().width + sense(host) * delta);
  });
  return handle;
}

let statusTimer = 0;
export function setStatus(ui, text, tone = 'info') {
  ui.status.textContent = text;
  ui.status.dataset.tone = tone;
  clearTimeout(statusTimer);
  if (tone === 'success') statusTimer = setTimeout(() => { ui.status.dataset.tone = 'info'; }, 4000);
}

// Boîte de dialogue maison (jamais confirm()/prompt() : ils bloquent la page).
export function openDialog(ui, { title, text, fields = [], confirm = 'Valider', danger = false }) {
  const dialog = ui.dialog;
  const inputs = fields.map(spec => {
    const input = spec.options
      ? el('select', { name: spec.name }, ...spec.options.map(([value, label]) => el('option', { value, textContent: label, selected: value === spec.value })))
      : el('input', { type: 'text', name: spec.name, value: spec.value ?? '', placeholder: spec.placeholder ?? '', ...(spec.pattern ? { pattern: spec.pattern } : {}) });
    return [spec.name, input, el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: spec.label }), input)];
  });
  const cancel = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Annuler'), value: 'cancel' });
  const ok = el('button', { type: 'submit', className: `ed-button ${danger ? 'danger' : 'primary'}`, textContent: t(confirm), value: 'ok' });
  const form = el('form', { method: 'dialog' }, el('h2', { textContent: title }), text ? el('p', { textContent: text }) : null,
    ...inputs.map(([, , wrap]) => wrap), el('div', { className: 'ed-dialog-actions' }, cancel, ok));
  dialog.replaceChildren(form);
  return new Promise(resolve => {
    cancel.addEventListener('click', () => dialog.close('cancel'));
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'ok' ? (fields.length ? Object.fromEntries(inputs.map(([name, input]) => [name, input.value])) : true) : null);
    }, { once: true });
    dialog.returnValue = '';
    dialog.showModal();
    (inputs[0]?.[1] ?? ok).focus();
  });
}
