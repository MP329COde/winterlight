// Catalogue de modèles prêts à poser : catégories, recherche, vignettes photographiées à la demande.
import { READY_CATEGORIES, readyModels, searchModels } from '../ready-models.js';
import { TREE_MODELS } from '../tree-models.js';
import { t } from '../i18n.js';
import { el } from './fields.js';
import { createPhotographer } from './element-picture.js';
import { createMarks, groupShapes, swatchOf } from './shapes.js';
import { libraryStrip } from './library-strip.js';

const PAGE = 48;

export function mountModelCatalog(ed, ui) {
  const search = el('input', { type: 'search', placeholder: t('Porte rouge, sapin, lanterne cuivre…'), ariaLabel: t('Rechercher un modèle') });
  const close = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Fermer') });
  const count = el('p', { className: 'ed-hint', role: 'status' });
  const tabs = el('div', { className: 'mc-tabs', role: 'group', ariaLabel: t('Catégories') });
  const grid = el('ul', { className: 'ab-grid mc-grid' });
  const scroll = el('div', { className: 'ab-scroll' }, grid);
  const dialog = el('dialog', { className: 'ab-dialog mc-dialog', ariaLabel: t('Catalogue de modèles') },
    el('header', { className: 'ab-head' }, el('h2', { textContent: t('Catalogue de modèles') }), close),
    el('div', { className: 'ab-search' }, search), count,
    el('div', { className: 'mc-body' }, tabs, scroll));
  const strip = libraryStrip(ed, dialog, 'models');
  dialog.prepend(strip.node);
  ui.root.append(dialog);

  let models = [], shown = [], category = '', drawn = 0;
  // Vignettes : une à la fois, seulement pour les cartes visibles, gardées jusqu'à la fermeture de l'éditeur.
  const pictures = new Map(), waiting = new Map();
  let photographer = null, busy = false;
  const watcher = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) waiting.set(target, target.model); else waiting.delete(target);
    }
    develop();
  }, { root: scroll, rootMargin: '160px' });

  async function develop() {
    if (busy) return;
    busy = true;
    while (dialog.open && waiting.size) {
      const [image, model] = waiting.entries().next().value;
      waiting.delete(image);
      if (!pictures.has(model.id)) {
        await new Promise(requestAnimationFrame);
        if (!dialog.open) break;
        try {
          photographer ??= createPhotographer(ed.viewport.engine);
          pictures.set(model.id, URL.createObjectURL(await photographer.shoot(model)));
        } catch (error) { console.warn('Vignette impossible :', model.id, error); pictures.set(model.id, ''); }
      }
      watcher.unobserve(image);
      if (pictures.get(model.id)) image.src = pictures.get(model.id);
    }
    busy = false;
  }

  const nameOf = model => [model.label, model.look].filter(Boolean).map(part => t(part)).join(' · ');
  const favorites = createMarks(localStorage, 'favorites'), recents = createMarks(localStorage, 'recents', 24);
  const chosen = new Map();

  function card(shape) {
    let model = chosen.get(shape.key) ?? shape.variants[0];
    const image = el('img', { alt: '', draggable: false });
    const look = el('small');
    const add = el('button', { type: 'button', className: 'mc-card', title: t('Ajouter à la scène') }, image, el('strong', { textContent: t(shape.label) }), look);
    const item = el('li', {}, add);
    let swatches = [];
    const choose = next => {
      model = next; chosen.set(shape.key, next);
      image.model = next; add.dataset.model = next.id;
      look.textContent = next.look ? t(next.look) : '';
      watcher.unobserve(image);
      if (pictures.get(next.id)) image.src = pictures.get(next.id); else { image.removeAttribute('src'); watcher.observe(image); }
      swatches.forEach(([variant, node]) => node.setAttribute('aria-pressed', String(variant === next)));
    };
    add.addEventListener('click', event => {
      recents.push(model.id);
      ed.addElement(model.type, { name: nameOf(model), params: model.params });
      // Majuscule : poser plusieurs modèles à la suite sans refermer le catalogue.
      if (!event.shiftKey) dialog.close();
    });
    const star = el('button', { type: 'button', className: 'mc-star', textContent: '★', title: t('Favori'), ariaLabel: t('Favori'), ariaPressed: String(favorites.has(shape.key)) });
    star.addEventListener('click', () => { favorites.toggle(shape.key); star.setAttribute('aria-pressed', String(favorites.has(shape.key))); if (category === '@favorites') render(); });
    item.append(star);
    if (shape.variants.length > 1) {
      swatches = shape.variants.map((variant, i) => {
        const color = swatchOf(variant), label = variant.look ? t(variant.look) : String(i + 1);
        const node = el('button', { type: 'button', className: 'mc-swatch', title: label, ariaLabel: label, textContent: color ? '' : String(i + 1) });
        if (color) node.style.background = color;
        node.addEventListener('click', () => choose(variant));
        return [variant, node];
      });
      item.append(el('div', { className: 'mc-swatches' }, ...swatches.map(([, node]) => node)));
    }
    choose(model);
    const selected = ed.selection?.kind === 'element' && ed.doc.elements.find(element => element.id === ed.selection.id);
    if (selected?.type === shape.variants[0].type) {
      const apply = el('button', { type: 'button', className: 'ed-mini mc-apply', textContent: t('Appliquer à la sélection'), title: t('Garder la place de l’élément choisi et lui donner ce modèle') });
      apply.addEventListener('click', () => { recents.push(model.id); ed.applyModel(selected.id, model.params); dialog.close(); });
      item.append(apply);
    }
    return item;
  }

  function more() {
    // Sur un grand écran, une page ne suffit pas toujours à remplir la fenêtre.
    do {
      if (drawn >= shown.length) return;
      grid.append(...shown.slice(drawn, drawn += PAGE).map(card));
    } while (scroll.scrollHeight < scroll.clientHeight + 300);
  }
  scroll.addEventListener('scroll', () => { if (scroll.scrollTop + scroll.clientHeight > scroll.scrollHeight - 600) more(); }, { passive: true });

  function render() {
    const found = searchModels(models, search.value, t);
    const shapes = groupShapes(found), recent = recents.list();
    const special = {
      '@favorites': shapes.filter(shape => favorites.has(shape.key)),
      '@recents': recent.map(id => found.find(model => model.id === id)).filter(Boolean).map(model => ({ ...groupShapes([model])[0], key: `recent|${model.id}` }))
    };
    shown = special[category] ?? (category ? shapes.filter(shape => shape.category === category) : shapes);
    watcher.disconnect(); waiting.clear();
    drawn = 0; grid.replaceChildren(); scroll.scrollTop = 0; more();
    count.textContent = shown.length ? t('{n} formes. Cliquez pour poser ; les pastilles changent la couleur ; avec Maj, le catalogue reste ouvert.', { n: shown.length })
      : category === '@favorites' ? t('Aucun favori : cliquez l’étoile d’une carte.') : t('Aucun modèle trouvé.');
    tabs.replaceChildren(...['', '@favorites', '@recents', ...Object.keys(READY_CATEGORIES)].map(id => {
      const total = special[id] ? special[id].length : id ? shapes.filter(shape => shape.category === id).length : shapes.length;
      const name = id === '' ? 'Tout' : id === '@favorites' ? 'Favoris' : id === '@recents' ? 'Récents' : READY_CATEGORIES[id];
      const tab = el('button', { type: 'button', className: 'mc-tab', disabled: !total && id !== category && id !== '@favorites' }, el('span', { textContent: t(name) }), el('small', { textContent: total }));
      tab.dataset.category = id;
      tab.setAttribute('aria-pressed', String(id === category));
      tab.addEventListener('click', () => { category = id; render(); tabs.querySelector(`[data-category="${id}"]`).focus(); });
      return tab;
    }));
  }

  let typing;
  search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(render, 150); });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    // Un champ de recherche rempli garderait Échap pour se vider : une seule pression ferme la fenêtre.
    if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
  });
  dialog.addEventListener('close', () => { watcher.disconnect(); waiting.clear(); photographer?.dispose(); photographer = null; });

  return {
    open(start = category, query) {
      if (query !== undefined) search.value = query;
      strip.draw();
      // Relu à chaque ouverture : les sapins créés dans l'atelier y entrent aussitôt.
      models = readyModels(TREE_MODELS);
      category = start;
      dialog.showModal(); search.focus(); render();
    }
  };
}
