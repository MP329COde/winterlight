// Atelier des modèles (onglet « Atelier des modèles ») : à gauche, la liste recherchable de toutes les
// familles du décor et des sapins, groupée par catégorie ; à droite, l'atelier de la famille choisie
// (createTreeEditor pour les sapins, createComponentEditor réglé sur la famille sinon).
// La catégorie « Créations » ouvre l'atelier 3D (model-editor.js) et les bibliothèques (library-manager.js).
// createWorkshop(container, { api, onChange }) → { element, show(id), trees, components, current, activeId, setActive }
import { el } from './fields.js';
import { t } from '../i18n.js';
import { createTreeEditor } from './tree-editor.js';
import { createComponentEditor } from './component-editor.js';
import { createModelEditor } from './model-editor.js';
import { createLibraryManager } from './library-manager.js';
import { COMPONENT_FAMILIES } from '../component-models.js';
import { LIBRARIES_ENTRY, OBJECTS_ENTRY, TREES_ENTRY, groupWorkshopEntries, workshopEntries } from './workshop-index.js';
import './workshop-view.css';

export function createWorkshop(container, { api = {}, onChange } = {}) {
  const entries = workshopEntries(Object.fromEntries(Object.entries(COMPONENT_FAMILIES).map(([family, spec]) => [family, spec.label])), { treesLabel: t('Sapins'), objectsLabel: t('Atelier 3D'), librariesLabel: t('Bibliothèques') });
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const state = { id: TREES_ENTRY, query: '' };
  let trees = null, components = null, switching = 0;

  const search = el('input', { type: 'search', className: 'te-search ws-search', placeholder: t('Rechercher (cheminée, sol, sapin…)'), ariaLabel: t('Rechercher un modèle') });
  const list = el('nav', { className: 'ws-list', ariaLabel: t('Familles de modèles') });
  const treesHost = el('div', { className: 'ws-host ed-models-host', hidden: true });
  const decorHost = el('div', { className: 'ws-host ed-models-host', hidden: true });
  // Ateliers « Créations » : un hôte chacun, créés à la première demande.
  const studios = Object.fromEntries([[OBJECTS_ENTRY, createModelEditor], [LIBRARIES_ENTRY, createLibraryManager]]
    .map(([id, create]) => [id, { create, view: null, host: el('div', { className: 'ws-host ed-models-host', hidden: true }) }]));
  const element = el('div', { className: 'ws' },
    el('div', { className: 'ws-side' },
      el('header', { className: 'ws-side-head' }, el('strong', { textContent: t('Atelier des modèles') }),
        el('small', { textContent: t('Les modèles enregistrés sont aussitôt proposés dans les scènes.') })),
      search, list),
    el('div', { className: 'ws-main' }, treesHost, decorHost, ...Object.values(studios).map(studio => studio.host)));
  container.append(element);

  function renderList() {
    const groups = groupWorkshopEntries(entries, state.query);
    list.replaceChildren(...groups.flatMap(group => [
      el('h3', { className: 'ws-group', textContent: t(group.category) }),
      ...group.items.map(item => {
        const button = el('button', { type: 'button', className: 'ws-item', textContent: item.label, title: `${t(item.category)} : ${item.label}` });
        button.dataset.id = item.id;
        button.setAttribute('aria-current', String(item.id === state.id));
        button.addEventListener('click', () => show(item.id));
        return button;
      })
    ]));
    if (!groups.length) list.append(el('p', { className: 'ws-empty', textContent: t('Aucune famille ne correspond à la recherche.') }));
  }

  // Affiche l'atelier d'une famille (ou des sapins). Les éditeurs sont créés à la première demande.
  async function show(id) {
    if (!byId.has(id)) return;
    const token = ++switching;
    for (const [key, studio] of Object.entries(studios)) if (key !== id) { studio.host.hidden = true; studio.view?.setActive(false); }
    if (studios[id]) {
      const studio = studios[id];
      studio.view ??= studio.create(studio.host, { api, onChange });
      treesHost.hidden = decorHost.hidden = true; studio.host.hidden = false;
      trees?.setActive(false); components?.setActive(false);
      studio.view.setActive(true);
    } else if (id === TREES_ENTRY) {
      trees ??= createTreeEditor(treesHost, { api, onChange });
      treesHost.hidden = false; decorHost.hidden = true;
      components?.setActive(false);
      trees.setActive(true);
    } else {
      components ??= createComponentEditor(decorHost, { api, onChange });
      treesHost.hidden = true; decorHost.hidden = false;
      trees?.setActive(false);
      if (components.family !== id) await components.setFamily(id); // peut être annulé par « modifications non enregistrées »
      if (token !== switching) return;
      if (components.family !== id) { renderList(); return; }
      components.setActive(true);
    }
    if (token !== switching) return;
    state.id = id;
    renderList();
    list.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }

  search.addEventListener('input', () => { state.query = search.value; renderList(); });
  search.addEventListener('keydown', event => {
    if (event.key === 'Escape' && search.value) { search.value = ''; state.query = ''; renderList(); event.stopPropagation(); }
    if (event.key === 'ArrowDown' || event.key === 'Enter') { list.querySelector('.ws-item')?.focus(); event.preventDefault(); }
  });
  list.addEventListener('keydown', event => {
    const buttons = [...list.querySelectorAll('.ws-item')];
    const at = buttons.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      buttons[Math.max(0, Math.min(buttons.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus();
    }
  });
  renderList();

  return {
    element,
    show,
    get trees() { return trees; },
    get components() { return components; },
    get activeId() { return state.id; },
    get objects() { return studios[OBJECTS_ENTRY].view; },
    // Atelier affiché (enregistrement, raccourcis) et modifications en attente dans les créations.
    get current() { return studios[state.id]?.view ?? (state.id === TREES_ENTRY ? trees : components); },
    get dirty() { return Object.values(studios).some(studio => studio.view?.dirty); },
    setActive(active) {
      if (!active) { trees?.setActive(false); components?.setActive(false); Object.values(studios).forEach(studio => studio.view?.setActive(false)); }
      else show(state.id);
    }
  };
}
