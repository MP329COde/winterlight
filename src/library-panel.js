// Section « Bibliothèque » de l'application : mes créations (scènes, sapins, décors) à ouvrir, rendre ou
// exporter, et celles reçues sous forme de fichier (importer, remixer, retirer). Rien n'est mis en ligne
// (src-tauri/src/library.rs et studio.rs).
import { t } from './i18n.js';
import { installed } from './library-runtime.js';
import { assetUrls, invoke, nativeFs, openStudio, store } from './studio/native.js';
import { featureReleased } from './release-gate.js';
import { KINDS, filterItems, remix } from './studio/packaging.js';
import { CHANGED_KEY, markChanged } from './studio/editor-api.js';
import './library-panel.css';

const message = error => t('Opération impossible : {message}', { message: String(error?.message ?? error) });

// Éditeur dans l'application : version à venir (src/release-gate.js) ; sans lui, rien ne s'ouvre ni ne se remixe.
const studio = featureReleased('editeur');

export function mountLibraryPanel({ $, native, onInstalled, escapeHtml }) {
  const list = $('library-list'), status = $('library-status'), heading = $('library-actions');
  if (!native) {
    status.textContent = t('L’importation et l’exportation de créations sont disponibles dans l’application de bureau.');
    return;
  }
  const esc = value => escapeHtml(String(value ?? ''));
  const button = (act, label, style = 'secondary', attrs = '') => `<button type="button" class="button ${style}" data-act="${act}" ${attrs}>${esc(label)}</button>`;
  const tools = document.createElement('div');
  tools.className = 'library-tools';
  tools.innerHTML = `<input type="search" data-filter="query" placeholder="${esc(t('Rechercher un fond, un sapin, un auteur…'))}" aria-label="${esc(t('Rechercher'))}">
    <select data-filter="kind" aria-label="${esc(t('Type'))}"><option value="all">${esc(t('Tous les types'))}</option>${Object.entries(KINDS).map(([value, label]) => `<option value="${value}">${esc(t(label))}</option>`).join('')}</select>`;
  status.before(tools);
  const mine = document.createElement('div');
  mine.className = 'library-mine';
  heading.insertAdjacentHTML('afterbegin', `${studio ? button('editor', t('Ouvrir l’éditeur complet'), 'primary') : ''}
    <label class="button secondary library-import">${esc(t('Importer un fichier'))}<input type="file" accept=".gz,.tgz,application/gzip" hidden></label>`);
  heading.after(mine);

  let own = [], busy = false;
  const filters = { query: '', kind: 'all' };
  const received = () => installed.filter(item => !item.local);

  // Carte d'une création : pastille du type, titre, détails, actions.
  const card = (kind, title, details, notes, actions, badges = [], poster = '') => `<li class="library-item" data-kind="${esc(kind)}">
    ${poster ? `<img class="library-thumb" src="${esc(poster)}" alt="" loading="lazy">` : `<span class="library-thumb" aria-hidden="true"></span>`}
    <div class="library-text"><strong>${esc(title)}</strong><small>${esc(details.filter(Boolean).join(' · '))}</small>
      <span class="library-badges">${[t(KINDS[kind]), ...badges].map(badge => `<span class="badge">${esc(badge)}</span>`).join('')}</span>
      ${notes ? `<p>${esc(String(notes).slice(0, 240))}</p>` : ''}</div>
    <div class="library-actions">${actions.join('')}</div></li>`;

  function renderReceived() {
    list.innerHTML = filterItems(received(), filters).map(item => {
      const data = `data-id="${esc(item.id)}"`;
      return card(item.kind ?? 'scene', item.name ?? item.id,
        [item.author && `${t('par')} ${item.author}`, item.license, item.date && new Date(item.date).toLocaleDateString(),
          item.derivedFrom && t('d’après « {name} »', { name: item.derivedFrom.name })],
        '', [studio ? button('remix', t('Remixer'), 'secondary', data) : '', button('uninstall', t('Retirer'), 'secondary', data)]);
    }).join('') || `<li class="hint">${esc(t(received().length ? 'Aucune création ne correspond à votre recherche.' : 'Aucune création importée pour le moment.'))}</li>`;
  }

  async function loadMine() {
    const url = await assetUrls();
    const loops = new Set((await nativeFs.list('baked')).filter(entry => entry.dir).map(entry => entry.name));
    const scenes = (await store.listScenes()).filter(item => !item.error && !item.overlay)
      .map(item => ({ kind: 'scene', id: item.id, name: item.label?.fr ?? item.id, poster: loops.has(item.id) ? url(`baked/${item.id}/poster.webp`) : '' }));
    const trees = (await store.listTrees()).filter(item => item.custom && !item.error).map(item => ({ kind: 'tree', id: item.id, name: item.label ?? item.name?.fr ?? item.id }));
    const decor = Object.entries(await store.listComponents()).flatMap(([family, spec]) => spec.presets.filter(item => item.custom)
      .map(item => ({ kind: 'component', family, id: item.id, name: item.name?.fr ?? item.id })));
    own = [...scenes, ...trees, ...decor];
    renderMine();
  }
  function renderMine() {
    const shown = filterItems(own, { query: filters.query, kind: filters.kind });
    mine.innerHTML = `<h3>${esc(t('Mes créations'))}</h3>${own.length ? '' : `<p class="hint">${esc(t(studio ? 'Rien pour le moment : ouvrez l’éditeur, ou la page Créer.' : 'Rien pour le moment : ouvrez la page Créer.'))}</p>`}
      <ul class="library-list">${shown.map(item => {
        const data = `data-id="${esc(item.id)}" data-kind="${item.kind}" data-family="${esc(item.family)}"`;
        return card(item.kind, item.name, [], '', [studio ? button('open', t('Modifier'), 'primary', data) : '',
          item.kind === 'scene' ? button('render', t('Rendre'), 'secondary', data) : '',
          button('export', t('Exporter'), 'secondary', data),
          button('delete', t('Supprimer'), 'secondary', data)], [], item.poster);
      }).join('')}</ul><h3>${esc(t('Créations importées'))}</h3>`;
  }

  async function load() {
    renderReceived();
    await loadMine().catch(error => console.warn('Atelier illisible', error));
  }

  const reload = id => { markChanged(); onInstalled?.(id); };
  const actions = {
    editor: () => openStudio(),
    async uninstall({ id }) {
      await invoke('library_remove', { id });
      status.textContent = t('Création supprimée. Rechargement…');
      reload(null);
    },
    async remix({ id }) {
      const item = installed.find(entry => entry.id === id && !entry.local);
      const copy = await remix(nativeFs, item);
      if (copy.kind === 'scene') await store.saveScene(copy.data);
      markChanged();
      await loadMine();
      status.textContent = t('Copie créée dans vos créations : vous pouvez la transformer librement.');
      await openStudio(copy.kind === 'scene' ? `scene=${copy.id}` : 'tab=trees');
    },
    open: ({ id, kind }) => openStudio(kind === 'scene' ? `scene=${id}` : 'tab=trees'),
    async render({ id }) {
      const item = own.find(entry => entry.id === id && entry.kind === 'scene');
      const { openRenderDialog } = await import('./studio/dialogs.js');
      let done = false;
      await openRenderDialog({ id, name: item.name, onDone: () => { done = true; } });
      if (done) reload(id);
    },
    async export({ id, kind, family }) {
      const item = own.find(entry => entry.id === id && entry.kind === kind && (entry.family ?? '') === (family ?? ''));
      const { openExportDialog } = await import('./studio/dialogs.js');
      await openExportDialog({ kind, id, family: family || undefined, name: item.name });
    },
    async delete({ id, kind, family }, target) {
      // Deux clics : la fenêtre de confirmation du navigateur n'existe pas dans toutes les vues natives.
      if (!target.dataset.armed) { target.dataset.armed = '1'; target.textContent = t('Confirmer la suppression'); return; }
      if (kind === 'scene') {
        await store.deleteScene(id);
        for (const file of await nativeFs.list(`baked/${id}`)) await nativeFs.remove(`baked/${id}/${file.name}`);
        reload(null);
      } else {
        if (kind === 'tree') await store.deleteTree(id); else await store.deleteComponent(family, id);
        markChanged();
        await loadMine();
      }
    }
  };
  const section = $('bibliotheque');
  section.addEventListener('click', async event => {
    const target = event.target.closest('[data-act]');
    if (!target || busy) return;
    busy = true;
    try { await actions[target.dataset.act](target.dataset, target); }
    catch (error) { status.textContent = message(error); }
    finally { busy = false; }
  });
  tools.addEventListener('input', event => {
    const key = event.target.dataset.filter;
    if (!key) return;
    filters[key] = event.target.value;
    renderReceived(); renderMine();
  });
  section.querySelector('.library-import input').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      status.textContent = t('Vérification du fichier…');
      const result = await invoke('studio_import', new Uint8Array(await file.arrayBuffer()));
      status.textContent = t(result.renamed ? '« {name} » ajoutée à côté de celle qui portait déjà ce nom. Rechargement…' : '« {name} » installée. Rechargement…', { name: result.name ?? result.id });
      reload(result.kind === 'scene' ? result.id : null);
    } catch (error) { status.textContent = message(error); }
  });
  // L'éditeur (autre fenêtre) a modifié des créations : on recharge en revenant ici.
  const openedAt = Date.now();
  window.addEventListener('focus', () => { if (Number(localStorage.getItem(CHANGED_KEY)) > openedAt) location.reload(); });

  // Chargée à la première ouverture de la section.
  const observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); load(); }
  });
  observer.observe(section);
}
