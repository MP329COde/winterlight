// Section « Bibliothèque » de l'application : créations publiées dans la bibliothèque partagée,
// installation et suppression sans ligne de commande (src-tauri/src/library.rs).
import { t } from './i18n.js';
import { installed } from './library-runtime.js';

const ERRORS = {
  offline: 'Bibliothèque injoignable. Vérifiez la connexion puis réessayez.',
  'no-library': 'La bibliothèque partagée n’est pas encore ouverte.',
  'rate-limited': 'Trop de requêtes vers GitHub. Réessayez dans quelques minutes.'
};
const message = error => t(ERRORS[String(error)] ?? `Opération impossible : ${String(error)}`);
const size = bytes => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`;

export function mountLibraryPanel({ $, native, onInstalled, escapeHtml }) {
  const list = $('library-list'), status = $('library-status'), refresh = $('library-refresh');
  if (!native) {
    status.textContent = t('La bibliothèque partagée est disponible dans l’application de bureau.');
    refresh.hidden = true;
    return;
  }
  let busy = false;
  const render = items => {
    const installedIds = new Set(installed.map(item => item.id));
    list.replaceChildren(...items.map(item => {
      const li = document.createElement('li');
      li.className = 'library-item';
      const here = installedIds.has(item.id);
      li.innerHTML = `<div class="library-text"><strong>${escapeHtml(item.name ?? item.id)}</strong>
        <small>${escapeHtml(item.author ? `${t('par')} ${item.author}` : '')}${item.license ? ` · ${escapeHtml(item.license)}` : ''}${item.bytes ? ` · ${size(item.bytes)}` : ''}${item.date ? ` · ${new Date(item.date).toLocaleDateString()}` : ''}</small>
        ${item.notes ? `<p>${escapeHtml(String(item.notes).slice(0, 240))}</p>` : ''}</div>
        <div class="library-actions">${here ? `<span class="badge">${t('Installée')}</span>` : ''}
        <button type="button" class="button ${here ? 'secondary' : 'primary'}" data-install="${escapeHtml(item.tag)}">${t(here ? 'Mettre à jour' : 'Installer')}</button>
        ${here ? `<button type="button" class="button secondary" data-remove="${escapeHtml(item.id)}">${t('Supprimer')}</button>` : ''}</div>`;
      return li;
    }));
    if (!items.length) status.textContent = t('Aucune création publiée pour le moment.');
  };
  const load = async () => {
    if (busy) return;
    busy = true; refresh.disabled = true;
    status.textContent = t('Chargement de la bibliothèque…');
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const { items } = await invoke('library_list');
      status.textContent = items.length ? t('{count} création(s) disponible(s).', { count: items.length }) : '';
      render(items);
    } catch (error) { status.textContent = message(error); list.replaceChildren(); }
    finally { busy = false; refresh.disabled = false; }
  };
  list.addEventListener('click', async event => {
    const install = event.target.closest('[data-install]'), remove = event.target.closest('[data-remove]');
    if ((!install && !remove) || busy) return;
    busy = true;
    list.querySelectorAll('button').forEach(button => { button.disabled = true; });
    const { invoke } = await import('@tauri-apps/api/core');
    try {
      if (install) {
        status.textContent = t('Téléchargement et vérification…');
        const result = await invoke('library_install', { tag: install.dataset.install });
        status.textContent = t('« {name} » installée. Rechargement…', { name: result.name ?? result.id });
        onInstalled?.(result.id);
      } else {
        await invoke('library_remove', { id: remove.dataset.remove });
        status.textContent = t('Création supprimée. Rechargement…');
        onInstalled?.(null);
      }
    } catch (error) {
      status.textContent = message(error);
      busy = false;
      list.querySelectorAll('button').forEach(button => { button.disabled = false; });
    }
  });
  refresh.addEventListener('click', load);
  // Chargée à la première ouverture de la section (aucun appel réseau au démarrage).
  const section = $('bibliotheque');
  const observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); load(); }
  });
  observer.observe(section);
}
