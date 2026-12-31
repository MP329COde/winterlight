// Atelier de travail autour de la vue 3D : barre d'outils de la vue, panneau « Rendu », préférences,
// statistiques, guides, recherche dans la hiérarchie et palette de commandes.
import { whileLoading } from './loading.js';
import { takesLetters } from './typing.js';
import './modern.css';
import { ELEMENT_TYPES } from '../scene-data.js';
import { t } from '../i18n.js';
import { el, field } from './fields.js';
import { setIcon } from './icons.js';
import { setStatus } from './shell.js';
import { displayName, objectLabel } from './panels.js';
import { createPalette, fold } from './command-palette.js';
import { loadPrefs, savePrefs, applyPrefs } from './prefs.js';
import { createPrefsDialog, labelled } from './studio-prefs.js';
import { actionOf, keyName } from './keymap.js';
import { createRenderController } from './studio-render.js';
import { FPS_CHOICES, PRESET_LABELS, VIEW_MODES, loadRender, maxRenderScale, saveRender, sanitizeRender, withOption, withPreset } from './render-options.js';
import { budgetLevel, lighterPreset, machineSignals, recommendedPreset } from './performance-budget.js';

const VIEWS = { front: 'Face', left: 'Gauche', right: 'Droite', top: 'Dessus', corner: 'Trois quarts' };
const LEVELS = { low: 'Basse', medium: 'Moyenne', high: 'Haute' };

export function mountStudio(ui, ed) {
  let render = loadRender(localStorage), prefs = loadPrefs(localStorage);
  const view = ui.canvas.parentElement;
  const hud = el('pre', { className: 'ed-hud', hidden: !render.stats });
  // Budget visible : i/s de l'aperçu animé, et « Soulager » quand la machine peine.
  const budget = el('span', { className: 'ed-budget', role: 'status', hidden: true });
  const relieve = el('button', { type: 'button', className: 'ed-tool ed-relieve', textContent: t('Soulager'), title: t('Passer au préréglage plus léger'), hidden: true });
  let slowTicks = 0;
  const recommended = recommendedPreset(machineSignals());
  const controller = createRenderController(() => render, stats => {
    const still = stats.idle || stats.paused || !stats.fps;
    budget.hidden = still;
    if (!still) {
      const level = budgetLevel(stats.fps, render.fps === 'max' ? stats.hz : render.fps);
      budget.textContent = `${Math.round(stats.fps)} ${t('i/s')}`;
      budget.dataset.level = level;
      slowTicks = level === 'bad' ? slowTicks + 1 : 0;
      relieve.hidden = slowTicks < 4 || !lighterPreset(render.preset);
    }
    hud.textContent = [`${Math.round(stats.fps)} ${t('i/s')} / ${stats.hz} Hz · ${stats.ms.toFixed(1)} ms${stats.paused ? ` · ${t('pause')}` : stats.idle ? ` · ${t('repos')}` : ''}`,
      `${stats.width} × ${stats.height}`, `${stats.calls} ${t('appels de dessin')}`, `${Math.round(stats.triangles / 1000)} k ${t('triangles')}`,
      `${stats.geometries} ${t('géométries')} · ${stats.textures} ${t('textures')}`].join('\n');
  }, () => {
    // Autre écran : définition et cadence sont recalculées pour lui.
    if (ed.viewport && ed.doc) ed.viewport.apply(ed.settingsFor(ed.doc), ed.doc);
    if (!panel.hidden) renderPanel();
  });

  // --- Barre de la vue -------------------------------------------------------------------------
  const button = (id, text, title, onClick) => {
    const node = el('button', { type: 'button', className: 'ed-tool', id, textContent: text, title, ariaLabel: title });
    node.addEventListener('click', onClick);
    return node;
  };
  const panelButton = button('ed-render-button', '', t('Options de rendu de l’aperçu'), () => togglePanel());
  panelButton.setAttribute('aria-expanded', 'false');
  const viewSelect = el('select', { id: 'ed-view-mode', title: t('Mode d’affichage'), ariaLabel: t('Mode d’affichage') },
    ...Object.entries(VIEW_MODES).map(([value, label]) => el('option', { value, textContent: t(label) })));
  viewSelect.addEventListener('change', () => setRender(withOption(render, 'view', viewSelect.value)));
  const angleSelect = el('select', { id: 'ed-view-angle', title: t('Angle de vue'), ariaLabel: t('Angle de vue') },
    el('option', { value: '', textContent: t('Vue…') }), ...Object.entries(VIEWS).map(([value, label]) => el('option', { value, textContent: t(label) })));
  angleSelect.addEventListener('change', () => { controller.look(angleSelect.value); angleSelect.value = ''; });
  const pause = button('ed-pause', '', t('Figer l’animation (économise la machine)'), () => setRender(withOption(render, 'paused', !render.paused)));
  const shot = button('ed-shot', '', t('Capturer l’image de la vue'), () => screenshot());
  const left = button('ed-toggle-left', '', t('Afficher ou masquer la bibliothèque ([)'), () => setPrefs({ ...prefs, showLeft: !prefs.showLeft }));
  const right = button('ed-toggle-right', '', t('Afficher ou masquer l’inspecteur (])'), () => setPrefs({ ...prefs, showRight: !prefs.showRight }));
  const settings = button('ed-prefs-button', '', t('Paramètres'), () => dialog.show());
  const command = button('ed-command', '', t('Palette de commandes (Ctrl+K)'), () => palette.show());
  for (const [node, name] of [[pause, 'pause'], [shot, 'download'], [left, 'panelLeft'], [right, 'panelRight'], [settings, 'settings'], [command, 'command']]) setIcon(node, name);
  const toolbar = el('div', { className: 'ed-viewbar' }, panelButton, budget, relieve, viewSelect, angleSelect, pause, shot, left, right, settings, command);
  relieve.addEventListener('click', () => { slowTicks = 0; relieve.hidden = true; setRender(withPreset(render, lighterPreset(render.preset))); });
  const panel = el('div', { className: 'ed-render-panel', hidden: true, role: 'group', ariaLabel: t('Options de rendu') });
  const thirds = el('div', { className: 'ed-thirds', hidden: true });
  const frame = el('div', { className: 'ed-frame', hidden: true });
  view.append(thirds, frame, toolbar, panel, hud);

  // --- Panneau « Rendu » -----------------------------------------------------------------------
  function renderPanel() {
    const { hz, dpr, cap } = controller.display, maxScale = maxRenderScale(dpr, cap);
    // Seules les cadences que l'écran peut afficher sont proposées.
    const rates = Object.fromEntries(FPS_CHOICES.filter(v => v < hz).map(v => [v, String(v)]));
    rates.max = t('Maximum de l’écran ({hz} i/s)', { hz });
    const shown = { fps: render.fps === 'max' || render.fps >= hz ? 'max' : render.fps, scale: Math.min(render.scale, maxScale) };
    const list = (key, label, values) => field(`render-${key}`, { type: 'enum', values }, String(shown[key] ?? render[key]),
      { label, onCommit: value => setRender(withOption(render, key, key === 'fps' && value !== 'max' ? Number(value) : value)) });
    const toggle = (key, label) => field(`render-${key}`, { type: 'bool' }, render[key], { label, onCommit: value => setRender(withOption(render, key, value)) });
    const number = (key, label, min, max, step) => field(`render-${key}`, { type: 'number', min, max, step }, shown[key] ?? render[key],
      { label, onCommit: value => setRender(withOption(render, key, value)) });
    const presets = el('div', { className: 'ed-presets', role: 'group', ariaLabel: t('Préréglage') },
      ...Object.entries(PRESET_LABELS).filter(([id]) => id !== 'custom').map(([id, label]) => {
        const node = el('button', { type: 'button', className: 'ed-tool', textContent: t(label) });
        node.dataset.preset = id;
        node.setAttribute('aria-pressed', String(render.preset === id));
        node.addEventListener('click', () => setRender(withPreset(render, id)));
        return node;
      }));
    const levels = labelled(LEVELS);
    // La reconstruction ne doit pas faire perdre le réglage en cours au clavier.
    const focused = panel.contains(document.activeElement) ? document.activeElement.closest('[data-field], [data-preset]') : null;
    const keep = focused && (focused.dataset.field ? `[data-field="${focused.dataset.field}"] :is(input, select)` : `[data-preset="${focused.dataset.preset}"]`);
    const advice = el('div', { className: 'ed-advice' },
      el('span', { textContent: t('Conseillé pour cette machine : {preset}', { preset: t(PRESET_LABELS[recommended]) }) }),
      render.preset === recommended ? null : el('button', { type: 'button', className: 'ed-mini', textContent: t('Appliquer'), onclick: () => setRender(withPreset(render, recommended)) }),
      lighterPreset(render.preset) ? el('button', { type: 'button', className: 'ed-mini', textContent: t('Soulager'), onclick: () => setRender(withPreset(render, lighterPreset(render.preset))) }) : null);
    panel.replaceChildren(presets, advice,
      number('scale', 'Résolution', .25, maxScale, .05),
      list('fps', 'Images par seconde', rates),
      list('shadowQuality', 'Ombres', { off: t('Aucune'), ...levels }),
      list('antialias', 'Anticrénelage', { off: t('Aucun'), fxaa: 'FXAA', smaa: 'SMAA', msaa: 'MSAA 4×' }),
      toggle('ao', 'Occlusion ambiante'),
      toggle('bloom', 'Halo lumineux'),
      list('textureQuality', 'Textures', levels),
      list('treeQuality', 'Détail des sapins', levels),
      list('fireQuality', 'Détail du feu', levels),
      number('particles', 'Flocons', 0, 400, 10),
      toggle('idleSaver', 'Ralentir au repos'),
      toggle('stats', 'Statistiques'),
      el('p', { className: 'ed-hint', textContent: t('Ces réglages ne concernent que cet aperçu : la scène et le précalcul ne changent pas.') }));
    if (keep) panel.querySelector(keep)?.focus();
  }
  function togglePanel(open = panel.hidden) {
    panel.hidden = !open;
    panelButton.setAttribute('aria-expanded', String(open));
    if (open) renderPanel();
  }

  function syncChrome() {
    panelButton.textContent = `${t('Rendu')} · ${t(PRESET_LABELS[render.preset])}`;
    viewSelect.value = render.view;
    pause.setAttribute('aria-pressed', String(render.paused));
    setIcon(pause, render.paused ? 'play' : 'pause');
    hud.hidden = !render.stats;
    left.setAttribute('aria-pressed', String(prefs.showLeft));
    right.setAttribute('aria-pressed', String(prefs.showRight));
    thirds.hidden = !prefs.guides;
    frame.hidden = prefs.frame === 'off';
    placeFrame();
  }
  // Cadre de diffusion : le plus grand rectangle au format choisi, centré dans la vue.
  function placeFrame() {
    if (frame.hidden) return;
    const [w, h] = prefs.frame.split(':').map(Number), { clientWidth, clientHeight } = view;
    const width = Math.min(clientWidth, clientHeight * w / h);
    frame.style.width = `${width}px`; frame.style.height = `${width * h / w}px`;
  }
  new ResizeObserver(placeFrame).observe(view);

  const sceneTab = () => ed.tab !== 'trees';
  function setRender(next) {
    const previous = render;
    render = sanitizeRender(next);
    controller.resetPacing();
    saveRender(localStorage, render);
    syncChrome();
    if (!panel.hidden) renderPanel();
    if (ed.viewport && ed.doc) {
      // Seuls les réglages qui touchent le moteur le reconfigurent.
      const engineKeys = Object.keys(render).filter(key => !['preset', 'paused', 'idleSaver', 'stats'].includes(key));
      const apply = () => { if (engineKeys.some(key => previous[key] !== render[key])) ed.viewport.apply(ed.settingsFor(ed.doc), ed.doc); controller.applyPaused(sceneTab()); };
      // Une autre finesse de textures ou d'arbres reconstruit la scène : quelques secondes.
      if (['textureQuality', 'treeQuality'].some(key => previous[key] !== render[key])) whileLoading(t('Changement de qualité…'), apply);
      else apply();
    }
  }
  function setPrefs(next) {
    prefs = next;
    savePrefs(localStorage, prefs);
    applyPrefs(ui.root, prefs);
    controller.setPrefs(prefs);
    syncChrome();
    ed.onPrefs?.(prefs);
  }
  const dialog = createPrefsDialog(ui.root, () => prefs, setPrefs);

  async function screenshot() {
    const done = await controller.screenshot(ed.doc?.id ?? 'winterlight');
    setStatus(ui, done ? t('Image enregistrée dans vos téléchargements.') : t('Capture indisponible : la scène n’est pas encore prête.'), done ? 'success' : 'error');
  }

  // --- Recherche dans la hiérarchie ------------------------------------------------------------
  const search = el('input', { type: 'text', className: 'ed-search', placeholder: t('Filtrer la hiérarchie…'), ariaLabel: t('Filtrer la hiérarchie') });
  function filterHierarchy() {
    const query = fold(search.value.trim());
    ui.hierarchy.classList.toggle('filtering', !!query);
    if (query) for (const details of ui.hierarchy.querySelectorAll('details:not([open])')) details.open = true;
    for (const row of ui.hierarchy.querySelectorAll('.ed-row')) row.classList.toggle('filtered-out', !!query && !fold(`${row.textContent} ${row.title}`).includes(query));
  }
  search.addEventListener('input', filterHierarchy);
  search.addEventListener('keydown', event => { if (event.key === 'Escape') { search.value = ''; filterHierarchy(); search.blur(); } });
  ui.hierarchy.before(search);
  new MutationObserver(filterHierarchy).observe(ui.hierarchy, { childList: true });

  // --- Palette de commandes --------------------------------------------------------------------
  function commands() {
    const list = [], add = (group, label, run, keys) => list.push({ group: t(group), label, run, keys });
    add('Fichier', t('Enregistrer'), () => ui.save.click(), 'Ctrl+S');
    add('Affichage', t('Paramètres'), () => dialog.show());
    add('Affichage', t('Options de rendu de l’aperçu'), () => togglePanel(true));
    add('Affichage', t('Capturer l’image de la vue'), screenshot);
    add('Affichage', t('Figer l’animation (économise la machine)'), () => pause.click());
    add('Affichage', t('Afficher ou masquer la bibliothèque'), () => left.click(), keyName(prefs.keys, 'left'));
    add('Affichage', t('Afficher ou masquer l’inspecteur'), () => right.click(), keyName(prefs.keys, 'right'));
    add('Affichage', t('Aide'), () => ui.helpPanel.open(), 'F1');
    add('Assistant', t('Demander à l’assistant'), () => ed.askAssistant?.(), 'Ctrl+J');
    for (const [id, label] of Object.entries(PRESET_LABELS)) if (id !== 'custom') add('Rendu', t(label), () => setRender(withPreset(render, id)));
    for (const [id, label] of Object.entries(VIEW_MODES)) add('Mode d’affichage', t(label), () => setRender(withOption(render, 'view', id)));
    if (ed.tab === 'trees' || !ed.doc) return list;
    for (const [id, label] of Object.entries(VIEWS)) add('Angle de vue', t(label), () => controller.look(id));
    add('Édition', t('Annuler'), () => ed.undo(), 'Ctrl+Z');
    add('Édition', t('Rétablir'), () => ed.redo(), 'Ctrl+Maj+Z');
    add('Édition', t('Dupliquer'), () => ed.duplicate(), 'Ctrl+D');
    add('Édition', t('Supprimer'), () => ed.deleteSelection(), 'Suppr');
    add('Édition', t('Masquer / afficher'), () => ed.toggleHidden(), keyName(prefs.keys, 'hide'));
    add('Édition', t('Cadrer'), () => ed.viewport.focus(), keyName(prefs.keys, 'focus'));
    add('Édition', t('Désélectionner'), () => ed.select(null), 'Échap');
    add('Édition', t('Caméra du précalcul'), () => ui.preview.click(), keyName(prefs.keys, 'preview'));
    add('Ajouter', t('Disperser…'), () => ed.scatter());
    if (ed.align) add('Édition', t('Aligner la sélection…'), () => ed.align());
    for (const [type, spec] of Object.entries(ELEMENT_TYPES)) if (type !== 'model' && !spec.hidden) add('Ajouter', t(spec.label), () => ed.addElement(type));
    for (const model of ed.models) add('Ajouter', model.name, () => ed.addElement('model', { model: model.path, name: model.name.replace(/\.(glb|gltf)$/i, '') }));
    for (const element of ed.doc.elements) add('Sélectionner', displayName(element, ed.doc.elements), () => { ed.select({ kind: 'element', id: element.id }); ed.viewport.focus(); });
    for (const object of ed.viewport.baseRoots()) {
      const target = ed.viewport.targetOf(object);
      if (target) add('Sélectionner', objectLabel(object), () => { ed.select({ kind: 'base', name: target }); ed.viewport.focus(); });
    }
    for (const option of ui.sceneSelect.querySelectorAll('option')) add('Ouvrir la scène', option.textContent, () => ed.loadScene(option.value));
    return list;
  }
  const palette = createPalette(ui.root, commands);

  // --- Clavier et pointeur ---------------------------------------------------------------------
  addEventListener('keydown', event => {
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === 'k' && !palette.open) { event.preventDefault(); palette.show(); return; }
    if (mod || event.altKey || takesLetters(document.activeElement) || document.querySelector('dialog[open]')) return;
    const action = actionOf(prefs.keys, event.key);
    if (action === 'left') left.click();
    else if (action === 'right') right.click();
    else if (event.key === 'Escape' && !panel.hidden) { event.stopImmediatePropagation(); togglePanel(false); }
  }, { capture: true });
  addEventListener('pointerdown', event => {
    // composedPath : le panneau se reconstruit au clic, la cible peut déjà avoir quitté la page.
    const path = event.composedPath();
    if (!panel.hidden && !path.includes(panel) && !path.includes(panelButton)) togglePanel(false);
  }, { capture: true });

  // --- Stabilité : une erreur inattendue est affichée et le travail est mis à l'abri ------------
  const report = error => {
    console.error(error);
    ed.scheduleRecovery();
    setStatus(ui, t('Erreur inattendue : {message}. Votre travail est conservé sur cet ordinateur.', { message: error?.message ?? String(error) }), 'error');
  };
  addEventListener('error', event => { if (event.error) report(event.error); });
  addEventListener('unhandledrejection', event => report(event.reason));

  applyPrefs(ui.root, prefs);
  controller.setPrefs(prefs);
  syncChrome();

  return {
    get render() { return render; },
    get prefs() { return prefs; },
    get display() { return controller.display; },
    setRender,
    setPrefs,
    attach: viewport => controller.attach(viewport),
    applyPaused: scene => controller.applyPaused(scene),
    refreshHelpers: () => controller.setPrefs(prefs),
    redraw: () => controller.redraw(),
    showPrefs: page => dialog.show(page)
  };
}
