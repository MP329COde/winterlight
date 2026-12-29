// Bibliothèques de modèles : composition, export / import .wlpack, partage GitHub.
// createLibraryManager(container, { api, onChange }) → { element, save, dirty, setActive, refresh }
import { History } from './state.js';
import { historyFor, writeHistory } from './history-keep.js';
import './tree-editor.css';
import './model-editor.css';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { openDialog } from './shell.js';
import { uniqueId } from '../scene-data.js';
import { isNative } from '../studio/native.js';

const TYPE_LABELS = { recipe: 'Objets 3D', model: 'Modèles importés', tree: 'Sapins', component: 'Décors' };
const keyOf = item => `${item.type}/${item.family ?? ''}/${item.id}`;
const button = (label, action, className = 'ed-button secondary') => {
  const node = el('button', { type: 'button', className, textContent: label });
  node.dataset.action = action;
  return node;
};

export function createLibraryManager(container, { api, onChange } = {}) {
  const state = { libraries: [], items: [], work: null, saved: null, remote: null };
  const snapshot = () => JSON.stringify(state.work);
  const dirty = () => !!state.work && snapshot() !== state.saved;

  const list = el('ul', { className: 'te-list', role: 'listbox', ariaLabel: t('Bibliothèques') });
  const title = el('h2', { className: 'te-title' });
  const sub = el('code', { className: 'te-id' });
  const body = el('div', { className: 'ml-body' });
  const message = el('p', { className: 'te-status', role: 'status' });
  const dialog = el('dialog', { className: 'ed-dialog' });
  const file = el('input', { type: 'file', accept: '.wlpack', hidden: true });
  let history = new History(), shown = null;
  const actions = {
    undo: button('↶', 'undo'), redo: button('↷', 'redo'),
    create: button(t('Nouvelle bibliothèque'), 'create', 'ed-button primary'), importFile: button(t('Importer (.wlpack)'), 'import'),
    remote: button(t('Partagées sur GitHub'), 'remote'),
    save: button(t('Enregistrer'), 'save', 'ed-button primary'), exportFile: button(t('Exporter'), 'export'),
    publish: button(t('Publier sur GitHub'), 'publish'), remove: button(t('Supprimer'), 'remove', 'ed-button danger')
  };
  const element = el('div', { className: 'te ml' },
    el('aside', { className: 'te-side' },
      el('div', { className: 'te-side-head' }, el('p', { className: 'ed-eyebrow', textContent: t('BIBLIOTHÈQUES') })),
      list, el('div', { className: 'te-side-actions' }, actions.create, actions.importFile, actions.remote), file),
    el('section', { className: 'te-main' },
      el('header', { className: 'te-head' },
        el('div', { className: 'te-head-text' }, el('div', { className: 'te-title-row' }, title), el('div', { className: 'te-sub' }, sub)),
        el('div', { className: 'te-head-actions' }, actions.undo, actions.redo, actions.remove, actions.publish, actions.exportFile, actions.save)),
      body, message),
    dialog);
  container.append(element);

  const status = (text, tone = 'info') => { message.textContent = text; message.dataset.tone = tone; };
  const ask = options => openDialog({ dialog }, options);
  const run = async (text, task) => {
    try { status(text); await task(); } catch (error) { status(error.message, 'error'); }
  };
  const confirmDiscard = async () => !dirty() || !!(await ask({ title: t('Modifications non enregistrées'),
    text: t('Abandonner les changements de cette bibliothèque ?'), confirm: t('Abandonner les modifications'), danger: true }));

  const keep = () => { if (shown && state.work) writeHistory(`bibliotheque.${shown}`, history, snapshot()); };
  addEventListener('pagehide', keep);
  function travel(way) {
    if (!state.work) return;
    const previous = history[way](snapshot());
    if (previous === null) return;
    state.work = JSON.parse(previous);
    render();
  }
  actions.undo.title = t('Annuler (Ctrl+Z)'); actions.redo.title = t('Rétablir (Ctrl+Y)');
  actions.undo.addEventListener('click', () => travel('undo'));
  actions.redo.addEventListener('click', () => travel('redo'));
  element.addEventListener('keydown', event => {
    const letter = event.key.toLowerCase();
    // Dans un champ de texte, le navigateur annule déjà la saisie.
    if (!(event.ctrlKey || event.metaKey) || (letter !== 'z' && letter !== 'y') || event.target.matches('input[type=text], textarea')) return;
    event.preventDefault(); event.stopPropagation();
    travel(letter === 'y' || event.shiftKey ? 'redo' : 'undo');
  });

  function chrome() {
    const work = state.work;
    actions.undo.disabled = !history.canUndo; actions.redo.disabled = !history.canRedo;
    actions.undo.hidden = actions.redo.hidden = !work || isNative();
    title.textContent = state.remote ? t('Partagées sur GitHub') : work?.name || t('Bibliothèques');
    sub.textContent = state.remote ? state.remote.repo : work ? `content/libraries/${work.id}.json · ${work.items.length} ${t('éléments')}` : '';
    actions.save.disabled = !dirty() || !work.items.length || !work.name.trim();
    actions.exportFile.disabled = actions.publish.disabled = !work || state.saved === null;
    actions.remove.disabled = !work;
    for (const key of ['save', 'exportFile', 'publish', 'remove']) actions[key].hidden = isNative() || !!state.remote;
    actions.importFile.hidden = actions.remote.hidden = actions.create.hidden = isNative();
  }

  function renderList() {
    list.replaceChildren(...state.libraries.map(library => {
      const row = el('li', { className: 'te-row', role: 'option', tabIndex: 0 }, el('span', { className: 'te-swatch me-kind-recipe' }),
        el('span', { className: 'te-row-text' }, el('span', { className: 'te-row-name', textContent: library.name ?? library.id }),
          el('code', { textContent: library.error ?? `${library.items.length} ${t('éléments')}` })));
      row.setAttribute('aria-selected', String(!state.remote && library.id === state.work?.id));
      const choose = async () => { if (!library.error && await confirmDiscard()) open(library.id); };
      row.addEventListener('click', choose);
      row.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(); } });
      return row;
    }));
    if (!state.libraries.length) list.append(el('li', { className: 'te-empty', textContent: t('Aucune bibliothèque.') }));
  }

  function renderBody() {
    if (state.remote) {
      body.replaceChildren(...state.remote.items.map(item => {
        const install = button(t('Installer'), 'install');
        install.addEventListener('click', () => run(t('Installation…'), async () => {
          const result = await api.installLibrary(item.tag);
          await changed(result.id);
          status(t('« {name} » installée : {count} fichier(s).', { name: result.name, count: result.written.length }), 'success');
        }));
        return el('div', { className: 'ml-remote' }, el('span', { textContent: `${item.name}${item.author ? ` — ${item.author}` : ''} · ${item.items} ${t('éléments')}` }), install);
      }));
      if (!state.remote.items.length) body.append(el('p', { className: 'te-help', textContent: t('Aucune bibliothèque publiée dans ce dépôt.') }));
      return;
    }
    const work = state.work;
    if (!work) {
      body.replaceChildren(el('p', { className: 'te-help', textContent: t('Regroupez vos objets, modèles, sapins et décors pour les retrouver, les exporter ou les partager.') }));
      return;
    }
    const input = (label, key, tag = 'input') => {
      const node = el(tag, tag === 'input' ? { type: 'text', value: work[key] ?? '', maxLength: 80 } : { value: work[key] ?? '', rows: 3 });
      node.addEventListener('input', () => { history.record(snapshot(), key); work[key] = node.value; chrome(); });
      return el('label', {}, el('span', { className: 'ed-field-label', textContent: label }), node);
    };
    const chosen = new Set(work.items.map(keyOf));
    // Les éléments dont le fichier a disparu restent cochés : on peut les retirer.
    const known = new Set(state.items.map(keyOf));
    const all = [...state.items, ...work.items.filter(item => !known.has(keyOf(item))).map(item => ({ ...item, label: `${item.id} (${t('introuvable')})` }))];
    const groups = Object.entries(TYPE_LABELS).map(([type, label]) => {
      const items = all.filter(item => item.type === type);
      if (!items.length) return null;
      return el('section', {}, el('p', { className: 'ed-eyebrow', textContent: t(label).toUpperCase() }), el('ul', { className: 'ml-items' }, ...items.map(item => {
        const box = el('input', { type: 'checkbox', checked: chosen.has(keyOf(item)) });
        box.addEventListener('change', () => {
          const { label: ignored, ...entry } = item;
          history.record(snapshot());
          work.items = box.checked ? [...work.items, entry] : work.items.filter(other => keyOf(other) !== keyOf(item));
          chrome();
        });
        return el('li', {}, el('label', {}, box, el('span', { textContent: item.label, title: item.label })));
      })));
    });
    body.replaceChildren(el('div', { className: 'ml-form' }, input(t('Nom'), 'name'), input(t('Auteur'), 'author'), input(t('Description'), 'description', 'textarea')),
      ...groups.filter(Boolean));
    if (!all.length) body.append(el('p', { className: 'te-help', textContent: t('Rien à regrouper pour l’instant : créez un objet dans l’atelier 3D ou importez un modèle.') }));
  }

  const render = () => { renderList(); renderBody(); chrome(); };

  function open(id) {
    if (id !== shown) keep();
    const library = state.libraries.find(item => item.id === id);
    state.remote = null;
    state.work = library ? structuredClone(library) : null;
    state.saved = library ? snapshot() : null;
    if (shown !== (library?.id ?? null)) { shown = library?.id ?? null; history = shown ? historyFor(`bibliotheque.${shown}`, snapshot()) : new History(); }
    status('');
    render();
  }

  async function refresh() {
    [state.libraries, state.items] = await Promise.all([api.listLibraries(), api.libraryItems()]);
    if (!Array.isArray(state.items)) state.items = [];
  }

  async function changed(id) {
    await refresh();
    open(id);
    onChange?.({ type: 'create', id, kind: 'model' });
  }

  async function save() {
    if (!dirty()) return true;
    try {
      await api.saveLibrary(state.work);
      await refresh(); open(state.work.id);
      status(t('Bibliothèque enregistrée.'), 'success');
      return true;
    } catch (error) { status(error.message, 'error'); return false; }
  }

  actions.create.addEventListener('click', async () => {
    if (!(await confirmDiscard())) return;
    const answer = await ask({ title: t('Nouvelle bibliothèque'), confirm: t('Créer'), fields: [{ name: 'name', label: t('Nom'), value: t('Ma bibliothèque') }] });
    if (!answer) return;
    const name = answer.name.trim() || t('Ma bibliothèque');
    state.remote = null;
    state.work = { id: uniqueId(name, state.libraries.map(item => item.id)), name, description: '', author: '', items: [] };
    state.saved = null;
    render();
    status(t('Cochez les éléments à regrouper, puis enregistrez.'));
  });
  actions.save.addEventListener('click', save);
  actions.remove.addEventListener('click', async () => {
    if (!(await ask({ title: t('Supprimer la bibliothèque ?'), text: t('Seul le regroupement est supprimé : les modèles restent.'), confirm: t('Supprimer'), danger: true }))) return;
    await run(t('Suppression…'), async () => {
      if (state.saved !== null) await api.deleteLibrary(state.work.id);
      await refresh(); open(null); status(t('Supprimée.'), 'success');
    });
  });
  actions.exportFile.addEventListener('click', () => run(t('Export en cours…'), async () => {
    if (!(await save())) return;
    const pack = await api.exportLibrary(state.work.id);
    const link = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(pack)], { type: 'application/json' })), download: `${state.work.id}.wlpack` });
    element.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    status(t('{count} fichier(s) exportés.', { count: pack.files.length }), 'success');
  }));
  actions.publish.addEventListener('click', async () => {
    if (!(await save())) return;
    const ok = await ask({ title: t('Publier sur GitHub ?'), confirm: t('Publier'),
      text: t('La bibliothèque « {name} » et ses fichiers seront publiés sur votre dépôt winterlight-library. Ne partagez que des créations originales ou libres.', { name: state.work.name }) });
    if (ok) await run(t('Publication…'), async () => { const result = await api.publishLibrary(state.work.id); status(t('Publiée : {url}', { url: result.url }), 'success'); });
  });
  actions.importFile.addEventListener('click', () => file.click());
  file.addEventListener('change', () => run(t('Vérification du fichier…'), async () => {
    const [picked] = file.files;
    file.value = '';
    if (!picked || !(await confirmDiscard())) return;
    const report = await api.checkPack(picked);
    const conflicts = report.files.filter(item => item.state === 'conflict').length;
    const ok = await ask({ title: t('Installer « {name} » ?', { name: report.library.name }), confirm: t('Installer'),
      text: `${t('{count} fichier(s).', { count: report.files.length })}${conflicts ? ` ${t('{count} existent déjà avec un autre contenu : ils seront conservés.', { count: conflicts })}` : ''}` });
    if (!ok) { status(''); return; }
    const result = await api.importPack(picked);
    await changed(result.id);
    status(t('« {name} » installée : {count} fichier(s).', { name: result.name, count: result.written.length }), 'success');
  }));
  actions.remote.addEventListener('click', async () => {
    if (!(await confirmDiscard())) return;
    await run(t('Lecture de GitHub…'), async () => {
      state.remote = await api.remoteLibraries();
      state.work = null; state.saved = null;
      render(); status('');
    });
  });
  window.addEventListener('winterlight:studio-changed', async () => {
    await refresh();
    if (!dirty() && !state.remote) open(state.work?.id); else renderList();
  });
  window.addEventListener('beforeunload', event => { if (dirty()) { event.preventDefault(); event.returnValue = ''; } });

  render();
  refresh().then(() => open(state.libraries.find(item => !item.error)?.id)).catch(error => status(error.message, 'error'));

  return {
    element, save, refresh,
    get dirty() { return dirty(); },
    // Au retour sur l'onglet, la liste des éléments disponibles est relue (sans perdre la saisie).
    setActive(active) { if (active) refresh().then(render).catch(error => status(error.message, 'error')); }
  };
}
