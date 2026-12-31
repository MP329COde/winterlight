// « Mes scènes » : vignettes, recherche, favoris, ouvrir, renommer, dupliquer, supprimer et corbeille.
import './scene-browser.css';
import { el } from './fields.js';
import { openMenu } from './menu.js';
import { createMarks } from './shapes.js';
import { fold } from './command-palette.js';
import { sceneThumbs } from '../scene-thumbs.js';
import { t } from '../i18n.js';

export function mountSceneBrowser(ed, ui) {
  const favorites = createMarks(localStorage, 'favorite-scenes');
  const search = el('input', { type: 'search', placeholder: t('Chercher une scène…'), ariaLabel: t('Chercher une scène') });
  const create = el('button', { type: 'button', className: 'ed-button primary', textContent: t('+ Nouvelle scène') });
  const close = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Fermer') });
  const body = el('div', { className: 'sb-body' });
  const dialog = el('dialog', { className: 'sb', ariaLabel: t('Mes scènes') },
    el('header', {}, el('h2', { textContent: t('Mes scènes') }), search, create, close), body);
  ui.root.append(dialog);
  close.addEventListener('click', () => dialog.close());
  create.addEventListener('click', () => { dialog.close(); ed.newScene(); });
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  let entries = [], versions = new Map();

  // Dernière version enregistrée, sinon la boucle précalculée, sinon le décor de base.
  const picture = entry => {
    const thumb = id => new URL(`./thumbs/${id}.jpg`, import.meta.url).href;
    const sources = [versions.get(entry.id)?.thumb, localStorage.getItem(`winterlight.scene-preview.${entry.id}`), sceneThumbs[entry.id], entry.builtin && thumb(entry.id), entry.base && entry.base !== 'empty' && thumb(entry.base)].filter(Boolean);
    const image = el('img', { alt: '', loading: 'lazy' });
    const next = () => { if (sources.length) image.src = sources.shift(); else { image.remove(); box.dataset.empty = t('Ouvrez la scène pour créer son aperçu'); } };
    image.addEventListener('error', next);
    const box = el('span', { className: 'sb-thumb' }, image);
    next();
    return box;
  };

  function card(entry) {
    const open = el('button', { type: 'button', className: 'sb-open', ariaCurrent: String(entry.id === ed.doc.id) }, picture(entry), el('strong', { textContent: entry.label, title: entry.label }),
      el('small', { textContent: entry.id === ed.doc.id ? t('Ouverte') : t(entry.group) }));
    open.dataset.scene = entry.id;
    open.addEventListener('click', () => { dialog.close(); if (entry.id !== ed.doc.id) ed.loadScene(entry.id); });
    const star = el('button', { type: 'button', className: 'mc-star', textContent: '★', title: t('Favori'), ariaLabel: t('Favori'), ariaPressed: String(favorites.has(entry.id)) });
    star.addEventListener('click', () => { favorites.toggle(entry.id); draw(); });
    const more = el('button', { type: 'button', className: 'sb-more', textContent: '⋯', title: t('Actions'), ariaLabel: t('Actions') });
    const then = run => () => { dialog.close(); run(); };
    const menu = event => {
      event.preventDefault();
      const rect = more.getBoundingClientRect();
      openMenu(dialog, { x: event.type === 'contextmenu' ? event.clientX : rect.left, y: event.type === 'contextmenu' ? event.clientY : rect.bottom + 4, label: t('Actions'), items: [
        { label: t('Ouvrir'), run: then(() => ed.loadScene(entry.id)) },
        { label: t('Dupliquer'), icon: 'copy', run: then(() => ed.duplicateScene(entry.id)) },
        !entry.builtin && { label: t('Renommer…'), run: then(() => ed.renameScene(entry.id)) },
        !entry.builtin && '-',
        !entry.builtin && { label: t('Supprimer…'), icon: 'trash', danger: true, run: then(() => ed.removeScene(entry.id)) }
      ] });
    };
    more.addEventListener('click', menu);
    const item = el('li', { className: 'sb-card' }, open, star, more);
    item.addEventListener('contextmenu', menu);
    return item;
  }

  function draw() {
    const word = fold(search.value.trim());
    const found = entries.filter(entry => !word || fold(`${entry.label} ${entry.id}`).includes(word));
    const group = (title, list) => list.length ? el('section', {}, el('h3', { textContent: title }), el('ul', { className: 'sb-grid' }, ...list.map(card))) : null;
    const trash = [...versions.values()].filter(version => !entries.some(entry => entry.id === version.scene) && ed.canRecreate(version.scene) && (!word || fold(version.scene).includes(word)));
    body.replaceChildren(...[
      group(t('Favoris'), found.filter(entry => favorites.has(entry.id))),
      group(t('Mes fonds'), found.filter(entry => !entry.builtin && !favorites.has(entry.id))),
      group(t('Scènes de l’application'), found.filter(entry => entry.builtin && !favorites.has(entry.id))),
      trash.length ? el('details', { className: 'sb-trash' }, el('summary', { textContent: `${t('Corbeille')} (${trash.length})` }), el('ul', { className: 'sb-grid' }, ...trash.map(version => {
        let doc = null;
        try { doc = JSON.parse(version.doc); } catch { /* version illisible */ }
        const restore = el('button', { type: 'button', className: 'ed-mini', textContent: t('Recréer') });
        restore.addEventListener('click', () => { dialog.close(); ed.recreateScene(doc); });
        return el('li', { className: 'sb-card' }, el('span', { className: 'sb-thumb' }, version.thumb ? el('img', { alt: '', src: version.thumb }) : null),
          el('strong', { textContent: doc?.label?.fr || version.scene }), doc ? restore : null);
      }))) : null
    ].filter(Boolean));
    if (!body.childElementCount) body.replaceChildren(el('p', { className: 'ed-hint', textContent: t('Aucune scène trouvée.') }));
  }
  search.addEventListener('input', draw);

  return {
    async open() {
      entries = ed.sceneEntries();
      search.value = '';
      draw();
      dialog.showModal();
      search.focus();
      // Vignettes et corbeille viennent de l'historique des versions.
      versions = new Map((await ed.versions.latest().catch(() => [])).map(version => [version.scene, version]));
      if (dialog.open) draw();
    }
  };
}
