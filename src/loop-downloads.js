// Démo web et télé : panneau « Scènes à télécharger ». Chaque scène précalculée se télécharge à
// l'avance, se lance ensuite d'un appui, et reste disponible sans connexion.
import './loop-downloads.css';
import { number, t } from './i18n.js';
import { canKeepLoops, forgetLoop, keepLoop, keptLoops } from './loop-cache.js';
import { moveFocus, sceneValue, totalSize } from './loop-geometry.js';
import { shippedEntries } from './photo-store.js';

export { sceneValue };

const size = bytes => `${number(bytes / 1048576, { maximumFractionDigits: 0 })} ${t('Mo')}`;
const element = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };

// L'application elle-même est gardée dès la première scène téléchargée (public/sw.js).
async function keepApplication() {
  if (!('serviceWorker' in navigator) || !globalThis.isSecureContext) return false;
  const root = new URL(import.meta.env?.BASE_URL ?? '/', location.href);
  await navigator.serviceWorker.register(new URL('sw.js', root), { scope: root.pathname });
  const worker = (await navigator.serviceWorker.ready).active;
  const list = await fetch(new URL('offline-files.json', root), { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
  const used = performance.getEntriesByType('resource').map(item => item.name.split('#')[0])
    .filter(name => name.startsWith(root.href) && !name.includes('/baked/') && !name.endsWith('/sw.js'));
  const channel = new MessageChannel();
  const done = new Promise(resolve => { channel.port1.onmessage = event => resolve(event.data.failed === 0); setTimeout(() => resolve(false), 120000); });
  worker.postMessage({ keep: [root.href, ...(list ?? []), ...used], complete: Array.isArray(list) }, [channel.port2]);
  return done;
}

/** onPlay(entry) : lance la scène. Rend null hors de la démo web ou sans boucle précalculée. */
export async function createLoopDownloads(onPlay) {
  if (!canKeepLoops()) return null;
  const entries = await shippedEntries();
  if (!entries.length) return null;
  let kept = await keptLoops(entries), queue = [], current = null, abort = null, shell = null, dialog = null, message = '';
  const progress = new Map(), rows = new Map();

  const say = text => { message = text; if (dialog) dialog.querySelector('.loops-status').textContent = text; };
  const refresh = () => {
    if (!dialog) return;
    for (const entry of entries) {
      const row = rows.get(entry.dir), has = kept.has(entry.dir), waiting = queue.includes(entry), busy = current === entry;
      row.main.textContent = has ? t('Lancer') : busy ? `${Math.round((progress.get(entry.dir) ?? 0) * 100)} %` : waiting ? t('En attente') : t('Télécharger');
      row.main.classList.toggle('ready', has);
      row.main.setAttribute('aria-label', `${row.main.textContent} : ${t(entry.label ?? entry.scene)}`);
      row.remove.hidden = !has; row.bar.hidden = !busy; row.bar.value = progress.get(entry.dir) ?? 0;
    }
    const missing = entries.filter(entry => !kept.has(entry.dir)), all = dialog.querySelector('.loops-all');
    all.hidden = !missing.length && !queue.length && !current;
    all.textContent = queue.length || current ? t('Arrêter') : t('Tout télécharger ({size})', { size: size(totalSize(missing)) });
    dialog.querySelector('.loops-count').textContent = t('Prêtes sans connexion : {count} sur {total} · {size}',
      { count: kept.size, total: entries.length, size: size(totalSize(entries.filter(entry => kept.has(entry.dir)))) });
  };

  async function run() {
    if (current) return;
    navigator.storage?.persist?.().catch(() => {});
    while (queue.length) {
      current = queue.shift(); abort = new AbortController(); refresh();
      const entry = current;
      try {
        await keepLoop(entry, { signal: abort.signal, onProgress: value => { progress.set(entry.dir, value); refresh(); } });
        kept.add(entry.dir); say(t('« {name} » est prête.', { name: t(entry.label ?? entry.scene) }));
        shell ??= keepApplication().catch(() => false);
      } catch (error) {
        if (error.name === 'AbortError') say(t('Téléchargement arrêté.'));
        else if (error.name === 'QuotaExceededError') { queue = []; say(t('Plus assez de place sur cet appareil. Supprimez une scène, puis réessayez.')); }
        else { console.warn(`Scène « ${entry.dir} » non téléchargée : ${error.message}`); say(t('Téléchargement impossible. Vérifiez la connexion, puis réessayez.')); }
      }
      progress.delete(entry.dir); current = null; refresh();
    }
    if (shell && !await shell) { shell = null; say(t('Scènes téléchargées. L’application, elle, aura besoin de la connexion pour s’ouvrir.')); }
  }
  const add = list => { for (const entry of list) if (!kept.has(entry.dir) && !queue.includes(entry) && current !== entry) queue.push(entry); refresh(); void run(); };
  const close = () => { dialog?.close(); dialog?.remove(); dialog = null; rows.clear(); };
  const play = entry => { close(); onPlay(entry); };

  function open() {
    if (dialog) return;
    const cards = entries.map(entry => {
      const name = t(entry.label ?? entry.scene);
      const main = element('button', { type: 'button', className: 'loops-main' }), bar = element('progress', { max: 1, value: 0, hidden: true });
      const remove = element('button', { type: 'button', className: 'loops-remove', textContent: t('Supprimer'), ariaLabel: `${t('Supprimer')} : ${name}` });
      main.addEventListener('click', () => kept.has(entry.dir) ? play(entry) : add([entry]));
      remove.addEventListener('click', async () => { await forgetLoop(entry); kept.delete(entry.dir); refresh(); main.focus(); });
      rows.set(entry.dir, { main, remove, bar });
      const poster = element('img', { src: `${import.meta.env?.BASE_URL ?? '/'}baked/${entry.dir}/${entry.poster ?? 'poster.webp'}`, alt: '', loading: 'lazy', decoding: 'async' });
      return element('li', {}, poster, element('strong', { textContent: name }), element('small', { textContent: size(entry.bytes ?? 0) }), bar, element('div', {}, main, remove));
    });
    const all = element('button', { type: 'button', className: 'loops-all' }), quit = element('button', { type: 'button', className: 'loops-close', textContent: t('Fermer') });
    all.addEventListener('click', () => { if (current || queue.length) { queue = []; abort?.abort(); refresh(); } else add(entries); });
    quit.addEventListener('click', close);
    dialog = element('dialog', { className: 'loops-dialog' },
      element('header', {}, element('h2', { textContent: t('Scènes à télécharger') }), all, quit),
      element('p', { textContent: t('Téléchargez les scènes à l’avance : elles se lancent aussitôt, même sans connexion.') }),
      element('p', { className: 'loops-count' }), element('p', { className: 'loops-status', role: 'status', textContent: message }),
      element('ul', {}, ...cards));
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    // Télécommande : les flèches passent d'un bouton à l'autre, sans changer la scène derrière.
    dialog.addEventListener('keydown', event => {
      event.stopPropagation();
      if (['GoBack', 'BrowserBack', 'XF86Back'].includes(event.key)) { event.preventDefault(); close(); return; }
      if (!event.key.startsWith('Arrow')) return;
      event.preventDefault();
      const buttons = [...dialog.querySelectorAll('button:not([hidden])')];
      const next = buttons[moveFocus(buttons.map(button => button.getBoundingClientRect()), Math.max(0, buttons.indexOf(document.activeElement)), event.key)];
      next?.focus(); next?.scrollIntoView({ block: 'nearest' });
    });
    document.body.append(dialog); refresh(); dialog.showModal();
    (kept.size ? rows.get([...kept][0]).main : all).focus();
  }
  return { open, close, get isOpen() { return !!dialog; } };
}
