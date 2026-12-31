// Fonds à télécharger (application de bureau, src-tauri/src/packs.rs). Au démarrage, les boucles
// rangées dans le dossier de données sont enregistrées ; dans la fenêtre principale, une boîte
// propose les fonds absents (une fois au premier lancement, puis depuis la bibliothèque).
import { t, number } from './i18n.js';
import { registerLibraryLoop } from './photo-store.js';
import { sceneThumbs } from './scene-thumbs.js';

const SEEN = 'winterlight.packs.v1';
const isDesktop = () => typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;

export async function loadPackLoops() {
  if (!isDesktop()) return;
  const { invoke, convertFileSrc } = await import('@tauri-apps/api/core');
  const { dir, loops } = await invoke('packs_installed');
  const base = convertFileSrc(`${String(dir).replace(/[\\/]+$/, '')}/`);
  // Les boucles livrées avec l'application passent avant celles-ci (findShipped).
  for (const { id, manifest } of loops) registerLibraryLoop({ id, dir: id, base, visualKey: manifest.key,
    scene: manifest.scene, settings: manifest.settings ?? {}, width: manifest.width, height: manifest.height, frames: manifest.frames });
}

export const missingPacks = packs => packs.filter(pack => !pack.installed);
export const totalBytes = packs => packs.reduce((sum, pack) => sum + (Number(pack.bytes) || 0), 0);
const size = bytes => `${number(bytes / 1048576, { maximumFractionDigits: 0 })} ${t('Mo')}`;

const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

async function openDialog(invoke, onClose) {
  if (document.querySelector('.packs-dialog')) return;
  // Relu à chaque ouverture : un téléchargement annulé ou une suppression change la liste.
  const packs = await invoke('packs_list');
  const missing = missingPacks(packs), removable = packs.filter(pack => pack.removable);
  // Rien de coché au départ : on ne télécharge que ce qu'on choisit.
  const boxes = missing.map(pack => element('input', { type: 'checkbox', value: pack.id }));
  const status = element('p', { className: 'packs-status', role: 'status' });
  const summary = element('strong');
  const chosen = () => missing.filter((_, index) => boxes[index].checked);
  const later = element('button', { type: 'button', className: 'button secondary', textContent: t('Plus tard') });
  const all = element('button', { type: 'button', className: 'button secondary', textContent: t('Tout cocher ou décocher') });
  const download = element('button', { type: 'button', className: 'button primary', textContent: t('Télécharger') });
  const update = () => {
    const picked = chosen();
    summary.textContent = t('{count} fonds · {size}', { count: picked.length, size: size(totalBytes(picked)) });
    download.disabled = !picked.length;
  };
  const thumb = pack => sceneThumbs[pack.id] ? [element('img', { src: sceneThumbs[pack.id], alt: '', loading: 'lazy' })] : [];
  const about = pack => [...thumb(pack), element('span', { textContent: t(pack.label) }), element('small', { textContent: size(pack.bytes) })];
  let removed = false;
  const installed = removable.map(pack => {
    const remove = element('button', { type: 'button', className: 'button secondary', textContent: t('Supprimer'), ariaLabel: `${t('Supprimer')} : ${t(pack.label)}` });
    // Pas un <label> : un clic sur la ligne supprimerait.
    const row = element('div', {}, ...about(pack), remove);
    remove.addEventListener('click', async () => {
      remove.disabled = true;
      try { await invoke('packs_remove', { id: pack.id }); removed = true; row.remove(); }
      catch (error) { console.warn(`Fond « ${pack.id} » non supprimé : ${error}`); remove.disabled = false; }
    });
    return row;
  });
  const dialog = element('dialog', { className: 'packs-dialog' },
    element('h2', { textContent: t('Fonds à télécharger') }),
    element('p', { textContent: t('Choisissez les fonds à installer. Les autres restent disponibles plus tard, depuis la bibliothèque.') }),
    element('div', { className: 'packs-list' }, ...missing.map((pack, index) => element('label', {}, boxes[index], ...about(pack)))),
    ...(installed.length ? [element('h3', { textContent: t('Fonds téléchargés') }), element('div', { className: 'packs-list' }, ...installed)] : []),
    summary, status, element('div', { className: 'packs-actions' }, later, all, download));

  let cancelled = false;
  const close = async () => {
    cancelled = true; dialog.close(); dialog.remove();
    if (removed) { await invoke('packs_refresh'); location.reload(); } else await onClose?.();
  };
  boxes.forEach(box => box.addEventListener('change', update));
  all.addEventListener('click', () => { const check = boxes.some(box => !box.checked); boxes.forEach(box => { box.checked = check; }); update(); });
  later.addEventListener('click', close);
  dialog.addEventListener('cancel', close);
  download.addEventListener('click', async () => {
    const picked = chosen();
    let done = 0, failed = 0;
    for (const control of [...boxes, all, download]) control.disabled = true;
    for (const pack of picked) {
      if (cancelled) break;
      status.textContent = t('Téléchargement {done} sur {count}…', { done: done + failed + 1, count: picked.length });
      try { await invoke('packs_install', { id: pack.id }); done++; }
      catch (error) { console.warn(`Fond « ${pack.id} » non installé : ${error}`); failed++; }
    }
    if (done) await invoke('packs_refresh');
    if (failed) {
      status.textContent = t('{count} fonds n’ont pas pu être téléchargés. Vérifiez la connexion, puis réessayez.', { count: failed });
      later.textContent = t('Fermer');
      later.onclick = () => { if (done) location.reload(); };
      return;
    }
    if (!cancelled) location.reload();
  });
  update();
  document.body.append(dialog);
  dialog.showModal();
}

export async function mountPacks() {
  if (!isDesktop()) return;
  const { invoke } = await import('@tauri-apps/api/core');
  const button = element('button', { type: 'button', className: 'button secondary packs-open' });
  const label = async () => {
    const packs = await invoke('packs_list'), count = missingPacks(packs).length;
    button.textContent = count ? t('Télécharger d’autres fonds ({count})', { count }) : t('Gérer les fonds téléchargés');
    button.hidden = !count && !packs.some(pack => pack.removable);
    return count;
  };
  const count = await label();
  button.addEventListener('click', () => openDialog(invoke, label));
  document.getElementById('bibliotheque')?.append(button);
  if (!count || localStorage.getItem(SEEN)) return;
  // Après l'assistant de premier lancement, jamais par-dessus.
  const show = () => {
    if (document.querySelector('.onboarding')) return void setTimeout(show, 1000);
    localStorage.setItem(SEEN, '1');
    openDialog(invoke, label);
  };
  setTimeout(show, 1500);
}
