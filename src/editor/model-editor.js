// Atelier 3D : objets en pièces (content/recipes/<id>.json + content/models/<id>.glb) et modèles
// importés. createModelEditor(container, { api, onChange })
//   → { element, save, revert, dirty, setActive, refresh, open }
import { historyFor, keepOnExit, writeHistory } from './history-keep.js';
import './tree-editor.css';
import './component-editor.css';
import './model-editor.css';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { History } from './state.js';
import { openDialog } from './shell.js';
import { modelUrl } from '../scene-overlay.js';
import { isNative } from '../studio/native.js';
import { recipeStats, validateRecipe } from '../model-parts.js';
import { PALETTES } from '../model-templates.js';
import { buildModelLayout } from './model-editor-layout.js';
import { createModelViewport } from './model-viewport.js';
import { newPart, renderPartFields, renderParts } from './model-inspector.js';
import { createModelActions, stem } from './model-editor-actions.js';

export function createModelEditor(container, { api, onChange } = {}) {
  const ui = buildModelLayout();
  container.append(ui.element);
  const state = { items: [], id: null, work: null, saved: null, selected: 0, query: '', active: false };
  let history = new History();
  // Un historique par objet, retrouvé à sa réouverture.
  const keep = () => { if (state.work && state.id) writeHistory(`objet.${state.id}`, history, snapshot()); };
  keepOnExit(() => (state.work && state.id ? [[`objet.${state.id}`, history, snapshot()]] : []));
  const snapshot = () => JSON.stringify(state.work);

  const status = (text, tone = 'info') => { ui.status.textContent = text; ui.status.dataset.tone = tone; };
  const current = () => state.work ? { kind: 'recipe', id: state.work.id, draft: state.saved === null }
    : state.items.find(item => item.id === state.id) ?? null;
  const dirty = () => !!state.work && snapshot() !== state.saved;
  const emit = (type, id, extra = {}) => onChange?.({ type, id, kind: 'model', ...extra });

  const viewport = createModelViewport(ui.canvas, {
    onPick: index => select(index),
    onDrag(phase, patch) {
      if (!state.work) return;
      if (phase === 'start') history.begin(snapshot());
      else if (phase === 'move') { Object.assign(state.work.parts[state.selected], patch); refreshChrome(); }
      else { history.end(snapshot()); refresh(); }
    }
  });

  function problems() {
    try { validateRecipe(state.work); return null; } catch (error) { return error.errors?.join(' ; ') ?? error.message; }
  }
  const preview = () => { if (state.work && !problems()) viewport.show(state.work, state.selected); };

  function renderList() {
    const query = state.query.toLowerCase();
    const drafts = state.work && state.saved === null ? [{ id: state.work.id, kind: 'recipe', label: state.work.name.fr, draft: true }] : [];
    const rows = [...drafts, ...state.items].filter(item => `${item.id} ${item.label}`.toLowerCase().includes(query));
    ui.list.replaceChildren(...rows.map(item => {
      const row = el('li', { className: 'te-row', role: 'option', tabIndex: 0 },
        el('span', { className: `te-swatch me-kind-${item.kind}` }),
        el('span', { className: 'te-row-text' }, el('span', { className: 'te-row-name', textContent: item.label }),
          el('code', { textContent: item.kind === 'recipe' ? t('modifiable') : t('importé') })));
      row.dataset.id = item.id;
      row.setAttribute('aria-selected', String(item.id === (state.work?.id ?? state.id)));
      const choose = async () => { if (item.id !== (state.work?.id ?? state.id) && await confirmDiscard()) await open(item.id); };
      row.addEventListener('click', choose);
      row.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(); } });
      return row;
    }));
    if (!rows.length) ui.list.append(el('li', { className: 'te-empty', textContent: t('Aucun objet. Créez-en un ou importez un .glb.') }));
  }

  // Titre, boutons et dimensions (sans reconstruire les champs en cours de saisie).
  function refreshChrome() {
    const item = current();
    ui.element.classList.toggle('is-dirty', dirty());
    ui.title.textContent = state.work?.name.fr ?? item?.label ?? t('Atelier 3D');
    ui.sub.textContent = state.work ? `content/models/${state.work.id}.glb${dirty() ? ` · ${t('non enregistré')}` : ''}` : item ? `content/models/${item.id}` : '';
    ui.recipeOnly.hidden = !state.work;
    ui.save.disabled = !dirty();
    ui.revert.disabled = !dirty() || state.saved === null;
    ui.undo.disabled = !history.canUndo;
    ui.redo.disabled = !history.canRedo;
    for (const key of ['duplicate', 'blenderBuild']) ui[key].disabled = !state.work;
    for (const key of ['remove', 'place', 'download', 'blenderOpen']) ui[key].disabled = !item;
    if (state.work && !problems()) {
      const stats = recipeStats(state.work);
      ui.stats.textContent = `${stats.size.map(v => v.toFixed(2)).join(' × ')} m · ${stats.triangles} ${t('triangles')}`;
    } else ui.stats.textContent = '';
  }

  const inspectorActions = {
    select,
    add(shape) { change(work => { work.parts.push(newPart(shape)); state.selected = work.parts.length - 1; }, { fields: true }); },
    duplicate() {
      change(work => {
        const copy = structuredClone(work.parts[state.selected]);
        copy.position = [...(copy.position ?? [0, 0, 0])];
        copy.position[0] += .1;
        work.parts.splice(++state.selected, 0, copy);
      }, { fields: true });
    },
    remove() {
      if (state.work.parts.length < 2) { status(t('Un objet garde au moins une pièce.'), 'error'); return; }
      change(work => { work.parts.splice(state.selected, 1); state.selected = Math.max(0, state.selected - 1); }, { fields: true });
    },
    // fn modifie la pièce choisie ou la recette ; live : saisie en cours, champs conservés.
    change(fn, { live = false, fields = false } = {}) {
      change(work => fn(work.parts[state.selected]), { live, fields });
    },
    commit() { history.end(snapshot()); refresh({ fields: false }); }
  };

  function change(fn, { live = false, fields = false } = {}) {
    if (!state.work) return;
    history.begin(snapshot());
    fn(state.work);
    const error = problems();
    status(error ?? '', error ? 'error' : 'info');
    if (live) { preview(); refreshChrome(); return; }
    history.end(snapshot());
    refresh({ fields: fields || !error });
  }

  function refresh({ fields = true } = {}) {
    if (state.work) {
      state.selected = Math.max(0, Math.min(state.selected, state.work.parts.length - 1));
      renderParts(ui.parts, state.work, state.selected, inspectorActions);
      if (fields) renderPartFields(ui.fields, state.work.parts[state.selected], inspectorActions);
      preview();
    }
    renderList();
    refreshChrome();
  }
  function select(index) { history.end(snapshot()); state.selected = index; refresh(); }

  async function open(id) {
    keep();
    history = new History();
    state.id = id; state.work = null; state.saved = null; state.selected = 0;
    const item = state.items.find(entry => entry.id === id);
    try {
      if (item?.kind === 'recipe') {
        state.work = await api.readRecipe(id);
        state.saved = snapshot();
        history = historyFor(`objet.${id}`, state.saved);
        refresh(); viewport.frame(); status('');
      } else {
        refresh();
        if (!item) viewport.show(null);
        else if (await viewport.showFile(modelUrl(`content/models/${id}`) ?? `/content/models/${id}`)) status(t('Modèle importé : ajoutez-le à une scène ou ouvrez-le dans Blender.'));
      }
    } catch (error) { status(error.message, 'error'); }
  }

  function draft(recipe) {
    keep();
    history = new History();
    state.work = recipe; state.saved = null; state.id = recipe.id; state.selected = 0;
    refresh(); viewport.frame();
    status(t('Nouvel objet : enregistrez-le pour pouvoir l’utiliser dans les scènes.'));
  }

  async function reload() {
    const [recipes, models] = await Promise.all([api.listRecipes(), api.listModels()]);
    const made = new Set(recipes.map(item => `${item.id}.glb`));
    state.items = [
      ...recipes.filter(item => !item.error).map(item => ({ id: item.id, kind: 'recipe', label: item.name.fr })),
      ...models.filter(model => !made.has(model.name)).map(model => ({ id: model.name, kind: 'model', label: stem(model.name) }))
    ];
    renderList();
  }

  async function save() {
    if (!state.work || !dirty()) return true;
    const error = problems();
    if (error) { status(error, 'error'); return false; }
    const created = state.saved === null;
    try {
      await (created ? api.createRecipe : api.saveRecipe)(state.work);
      state.saved = snapshot();
      await reload(); refreshChrome();
      emit(created ? 'create' : 'save', state.work.id);
      status(t('Enregistré : content/models/{id}.glb', { id: state.work.id }), 'success');
      return true;
    } catch (failure) { status(failure.message, 'error'); return false; }
  }

  async function revert() {
    if (!state.work || state.saved === null) return;
    history.begin(snapshot());
    state.work = JSON.parse(state.saved);
    history.end(snapshot());
    refresh();
  }

  function travel(step) {
    const previous = history[step](snapshot());
    if (previous === null) return;
    state.work = JSON.parse(previous);
    refresh();
  }

  async function confirmDiscard() {
    if (!dirty()) return true;
    return !!(await openDialog(ui, { title: t('Modifications non enregistrées'), text: t('Abandonner les changements de cet objet ?'), confirm: t('Abandonner les modifications'), danger: true }));
  }

  async function blenderStatus() {
    if (isNative()) { ui.blender.hidden = true; return; }
    try {
      const info = await api.blender();
      ui.blenderState.textContent = info.live ? (info.outdated ? t('Blender {version} ouvert : extension à réinstaller.', { version: info.live }) : t('Blender {version} connecté.', { version: info.live }))
        : info.path ? t('Blender détecté, non connecté.') : t('Blender introuvable.');
      ui.blenderBuild.hidden = ui.blenderInstall.hidden = !info.path && !info.live;
    } catch (error) { ui.blenderState.textContent = error.message; }
  }

  const actions = createModelActions({ api, ui, state, editor: { status, current, dirty, emit, save, open, reload, draft, confirmDiscard, refresh, blenderStatus } });

  // --- Liaisons ---
  ui.palette.append(...Object.entries(PALETTES).map(([id, item]) => el('option', { value: id, textContent: t(item.label) })));
  ui.search.addEventListener('input', () => { state.query = ui.search.value; renderList(); });
  for (const key of ['create', 'duplicate', 'remove', 'variant', 'download', 'place', 'askAi', 'blenderOpen', 'blenderBuild', 'blenderPull', 'blenderInstall']) {
    ui[key].addEventListener('click', () => actions[key]());
  }
  ui.importFile.addEventListener('click', () => ui.file.click());
  ui.file.addEventListener('change', () => { actions.importFiles([...ui.file.files]); ui.file.value = ''; });
  ui.save.addEventListener('click', save);
  ui.revert.addEventListener('click', revert);
  ui.undo.addEventListener('click', () => travel('undo'));
  ui.redo.addEventListener('click', () => travel('redo'));
  ui.frame.addEventListener('click', () => viewport.frame());
  const setMode = mode => {
    viewport.setMode(mode);
    for (const node of ui.modes) node.setAttribute('aria-pressed', String(node.dataset.action === mode));
  };
  for (const node of ui.modes) node.addEventListener('click', () => setMode(node.dataset.action));
  ui.snap.addEventListener('click', () => {
    const on = ui.snap.getAttribute('aria-pressed') !== 'true';
    ui.snap.setAttribute('aria-pressed', String(on));
    viewport.setSnap(on);
  });

  // Raccourcis actifs quand l'atelier est affiché : G/R/S, F, Suppr, Ctrl+D, Ctrl+Z.
  window.addEventListener('keydown', event => {
    if (!state.active || !ui.element.isConnected || [...document.querySelectorAll('dialog[open]')].some(node => !node.contains(ui.element))) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName) || document.activeElement?.closest('.ai-panel')) return;
    const key = event.key.toLowerCase(), mod = event.ctrlKey || event.metaKey;
    if (mod && (key === 'z' || key === 'y')) travel(key === 'y' || event.shiftKey ? 'redo' : 'undo');
    else if (mod && key === 'd') inspectorActions.duplicate();
    else if (mod) return;
    else if (key === 'g') setMode('translate');
    else if (key === 'r') setMode('rotate');
    else if (key === 's') setMode('scale');
    else if (key === 'f') viewport.frame();
    else if ((key === 'delete' || key === 'backspace') && state.work) inspectorActions.remove();
    else return;
    event.preventDefault(); event.stopPropagation();
  }, true);
  window.addEventListener('beforeunload', event => { if (dirty()) { event.preventDefault(); event.returnValue = ''; } });
  // L'IA (ou une bibliothèque installée) a changé des fichiers : liste relue, travail en cours conservé.
  window.addEventListener('winterlight:studio-changed', async () => {
    await reload();
    if (state.work && !dirty() && state.saved !== null) await open(state.work.id);
    else refreshChrome();
  });

  const ready = reload().then(async () => { if (!state.work && !state.id) await open(state.items[0]?.id ?? null); })
    .catch(error => status(error.message, 'error'));
  refreshChrome();

  return {
    element: ui.element, ready, save, revert, open,
    create: () => actions.create(),
    // Brouillon préparé ailleurs (formes choisies dans la scène).
    async start(recipe) { await ready; if (await confirmDiscard()) draft(recipe); },
    refresh: reload,
    get dirty() { return dirty(); },
    setActive(active) {
      state.active = !!active;
      viewport.setActive(state.active);
      if (state.active) blenderStatus();
    }
  };
}
