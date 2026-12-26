// Section « Bibliothèque » de l'application : mes créations (scènes, sapins, décors) à ouvrir, rendre,
// exporter ou proposer, et le catalogue partagé (recherche, installation, remix, signalement) sans ligne de
// commande (src-tauri/src/library.rs et studio.rs).
import { t } from './i18n.js';
import { installed } from './library-runtime.js';
import { assetUrls, invoke, nativeFs, openStudio, store } from './studio/native.js';
import { featureReleased } from './release-gate.js';
import { KINDS, filterItems, remix } from './studio/packaging.js';
import { CHANGED_KEY, markChanged } from './studio/editor-api.js';
import './library-panel.css';

const ERRORS = {
  offline: 'Bibliothèque injoignable. Vérifiez la connexion puis réessayez.',
  'no-library': 'La bibliothèque partagée n’est pas encore ouverte.',
  'rate-limited': 'Trop de requêtes vers GitHub. Réessayez dans quelques minutes.'
};
const message = error => t(ERRORS[String(error)] ?? 'Opération impossible : {message}', { message: String(error?.message ?? error) });
const size = bytes => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`;

// Éditeur dans l'application : version à venir (src/release-gate.js) ; sans lui, rien ne s'ouvre ni ne se remixe.
const studio = featureReleased('editeur');

export function mountLibraryPanel({ $, native, onInstalled, escapeHtml }) {
  const list = $('library-list'), status = $('library-status'), refresh = $('library-refresh');
  if (!native) {
    status.textContent = t('La bibliothèque partagée est disponible dans l’application de bureau.');
    refresh.hidden = true;
    return;
  }
  const esc = value => escapeHtml(String(value ?? ''));
  const button = (act, label, style = 'secondary', attrs = '') => `<button type="button" class="button ${style}" data-act="${act}" ${attrs}>${esc(label)}</button>`;
  const tools = document.createElement('div');
  tools.className = 'library-tools';
  tools.innerHTML = `<input type="search" data-filter="query" placeholder="${esc(t('Rechercher un fond, un sapin, un auteur…'))}" aria-label="${esc(t('Rechercher'))}">
    <select data-filter="kind" aria-label="${esc(t('Type'))}"><option value="all">${esc(t('Tous les types'))}</option>${Object.entries(KINDS).map(([value, label]) => `<option value="${value}">${esc(t(label))}</option>`).join('')}</select>
    <select data-filter="origin" aria-label="${esc(t('Origine'))}">${[['all', 'Toutes les origines'], ['official', 'Officielles'], ['community', 'Communauté'], ['installed', 'Installées']].map(([value, label]) => `<option value="${value}">${esc(t(label))}</option>`).join('')}</select>`;
  status.before(tools);
  const mine = document.createElement('div');
  mine.className = 'library-mine';
  refresh.parentElement.insertAdjacentHTML('afterbegin', `${studio ? button('editor', t('Ouvrir l’éditeur complet'), 'primary') : ''}
    <label class="button secondary library-import">${esc(t('Importer un fichier'))}<input type="file" accept=".gz,.tgz,application/gzip" hidden></label>`);
  refresh.parentElement.after(mine);

  let items = [], own = [], busy = false, loaded = false;
  const filters = { query: '', kind: 'all', origin: 'all' };
  const installedIds = () => new Set(installed.filter(item => !item.local).map(item => item.id));

  // Carte d'une création : pastille du type, titre, détails, actions.
  const card = (kind, title, details, notes, actions, badges = [], poster = '') => `<li class="library-item" data-kind="${esc(kind)}">
    ${poster ? `<img class="library-thumb" src="${esc(poster)}" alt="" loading="lazy">` : `<span class="library-thumb" aria-hidden="true"></span>`}
    <div class="library-text"><strong>${esc(title)}</strong><small>${esc(details.filter(Boolean).join(' · '))}</small>
      <span class="library-badges">${[t(KINDS[kind]), ...badges].map(badge => `<span class="badge">${esc(badge)}</span>`).join('')}</span>
      ${notes ? `<p>${esc(String(notes).slice(0, 240))}</p>` : ''}</div>
    <div class="library-actions">${actions.join('')}</div></li>`;

  function renderShared() {
    const ids = installedIds();
    const online = new Set(items.map(item => item.id));
    const shown = filterItems(items, { ...filters, installedIds: ids });
    // Installées mais plus publiées (retirées après un signalement, par exemple) : signalées comme telles.
    const withdrawn = loaded ? filterItems(installed.filter(item => !item.local && !online.has(item.id)), { ...filters, origin: filters.origin === 'installed' ? 'all' : filters.origin, installedIds: ids }) : [];
    list.innerHTML = [...shown.map(item => {
      const here = ids.has(item.id), data = `data-tag="${esc(item.tag)}" data-id="${esc(item.id)}"`;
      return card(item.kind ?? 'scene', item.name ?? item.id,
        [item.author && `${t('par')} ${item.author}`, item.license, item.bytes && size(item.bytes), item.date && new Date(item.date).toLocaleDateString(),
          item.derivedFrom && t('d’après « {name} »', { name: item.derivedFrom.name })],
        item.notes, [button('install', t(here ? 'Mettre à jour' : 'Installer'), here ? 'secondary' : 'primary', data),
          here && studio ? button('remix', t('Remixer'), 'secondary', data) : '', here ? button('uninstall', t('Retirer'), 'secondary', data) : '',
          button('report', t('Signaler'), 'secondary library-report', data)],
        [item.official ? t('Officielle') : t('Communauté'), ...(here ? [t('Installée')] : [])]);
    }), ...withdrawn.map(item => card(item.kind ?? 'scene', item.name ?? item.id, [item.author && `${t('par')} ${item.author}`], t('Cette création n’est plus publiée dans la bibliothèque.'),
      [studio ? button('remix', t('Remixer'), 'secondary', `data-id="${esc(item.id)}"`) : '', button('uninstall', t('Retirer'), 'secondary', `data-id="${esc(item.id)}"`)], [t('Retirée')]))].join('');
    if (loaded) status.textContent = shown.length || withdrawn.length ? t('{count} création(s) disponible(s).', { count: shown.length })
      : items.length ? t('Aucune création ne correspond à votre recherche.') : t('Aucune création publiée pour le moment.');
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
          button('export', t('Exporter'), 'secondary', data), button('propose', t('Proposer'), 'secondary', data),
          button('delete', t('Supprimer'), 'secondary', data)], [], item.poster);
      }).join('')}</ul><h3>${esc(t('Bibliothèque partagée'))}</h3>`;
  }

  async function load() {
    if (busy) return;
    busy = true; refresh.disabled = true;
    status.textContent = t('Chargement de la bibliothèque…');
    try {
      await loadMine().catch(error => console.warn('Atelier illisible', error));
      ({ items } = await invoke('library_list'));
      loaded = true;
      renderShared();
    } catch (error) { loaded = false; status.textContent = message(error); list.replaceChildren(); }
    finally { busy = false; refresh.disabled = false; }
  }

  const reload = id => { markChanged(); onInstalled?.(id); };
  const actions = {
    editor: () => openStudio(),
    async install({ tag }) {
      status.textContent = t('Téléchargement et vérification…');
      const result = await invoke('library_install', { tag });
      status.textContent = t('« {name} » installée. Rechargement…', { name: result.name ?? result.id });
      reload(items.find(item => item.tag === tag)?.kind === 'scene' ? result.id : null);
    },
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
    async report({ id }) { (await import('./studio/dialogs.js')).openReportDialog(items.find(item => item.id === id)); },
    open: ({ id, kind }) => openStudio(kind === 'scene' ? `scene=${id}` : 'tab=trees'),
    async render({ id }) {
      const item = own.find(entry => entry.id === id && entry.kind === 'scene');
      const { openRenderDialog } = await import('./studio/dialogs.js');
      let done = false;
      await openRenderDialog({ id, name: item.name, onDone: () => { done = true; } });
      if (done) reload(id);
    },
    async export(data) { await share(data, 'export'); },
    async propose(data) { await share(data, 'propose'); },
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
  async function share({ id, kind, family }, mode) {
    const item = own.find(entry => entry.id === id && entry.kind === kind && (entry.family ?? '') === (family ?? ''));
    const { openShareDialog } = await import('./studio/dialogs.js');
    await openShareDialog({ kind, id, family: family || undefined, name: item.name, mode });
  }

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
    renderShared(); renderMine();
  });
  section.querySelector('.library-import input').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      status.textContent = t('Téléchargement et vérification…');
      const result = await invoke('studio_import', new Uint8Array(await file.arrayBuffer()));
      status.textContent = t('« {name} » installée. Rechargement…', { name: result.name ?? result.id });
      reload(result.kind === 'scene' ? result.id : null);
    } catch (error) { status.textContent = message(error); }
  });
  refresh.addEventListener('click', load);

  // L'éditeur (autre fenêtre) a modifié des créations : on recharge en revenant ici.
  const openedAt = Date.now();
  window.addEventListener('focus', () => { if (Number(localStorage.getItem(CHANGED_KEY)) > openedAt) location.reload(); });

  // Chargée à la première ouverture de la section (aucun appel réseau au démarrage).
  const observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); load(); }
  });
  observer.observe(section);
}
