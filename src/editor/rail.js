// Bande verticale à gauche : une rubrique ouverte à la fois, sur toute la hauteur ; un second clic referme.
// Dépôt dans la vue des cartes glissées depuis la bibliothèque.
import './rail.css';
import { el } from './fields.js';
import { icon } from './icons.js';
import { DRAG_TYPE } from './shelf.js';
import { t } from '../i18n.js';

const RAIL = [['add', 'Ajouter', 'plus'], ['terrain', 'Terrain', 'terrain'], ['tasks', 'Tâches', 'tasks'], ['garlands', 'Guirlandes', 'stringlights'], ['weather', 'Météo', 'snowdrift'],
  ['light', 'Lumière', 'light'], ['objects', 'Objets', 'eye'], ['workshops', 'Ateliers', 'cube']];

export function mountRail(ed, ui) {
  const left = ui.root.querySelector('.ed-left'), view = ui.canvas.parentElement;
  const panels = el('div', { className: 'ed-left-panels' }, ...left.querySelectorAll(':scope > .ed-panel'));
  const buttons = RAIL.map(([id, label, name]) => {
    const node = el('button', { type: 'button', title: t(label) }, icon(name, 20), el('span', { textContent: t(label) }));
    node.dataset.rail = id;
    return node;
  });
  const nav = el('nav', { className: 'ed-rail', ariaLabel: t('Rubriques') }, ...buttons);
  const settings = el('button', { type: 'button', className: 'ed-rail-settings', title: t('Paramètres') }, icon('settings', 20), el('span', { textContent: t('Paramètres') }));
  settings.addEventListener('click', () => ui.root.querySelector('#ed-prefs-button, .ed-prefs-button')?.click());
  nav.append(settings);
  left.prepend(nav, panels);

  // Rang et visibilité des rubriques choisis dans les paramètres.
  ed.applyRail = ({ railOrder, railHidden }) => {
    for (const id of railOrder) { const node = buttons.find(item => item.dataset.rail === id); node.hidden = railHidden.includes(id); nav.insertBefore(node, settings); }
    if (railHidden.includes(ui.root.dataset.rail) && ed.doc) ed.showLibrary('add');
  };
  ed.applyRail(ed.studio.prefs);

  const sync = () => {
    const open = !ui.root.classList.contains('rail-closed');
    for (const node of buttons) node.setAttribute('aria-pressed', String(open && node.dataset.rail === ui.root.dataset.rail));
  };
  for (const node of buttons) node.addEventListener('click', () => {
    const id = node.dataset.rail, closing = ui.root.dataset.rail === id && !ui.root.classList.contains('rail-closed');
    ui.root.classList.toggle('rail-closed', closing);
    if (closing) ed.terrain?.leave();
    if (!closing) { ed.libraryQuery = ''; ed.showLibrary(id); }
    sync();
  });
  new MutationObserver(sync).observe(ui.root, { attributes: true, attributeFilter: ['data-rail', 'class'] });
  ui.root.dataset.rail ??= 'add';
  sync();

  view.addEventListener('drop', event => {
    const data = event.dataTransfer?.getData(DRAG_TYPE);
    if (!data) return;
    const { type, params, label } = JSON.parse(data);
    if (type === 'customhouse') { ed.openHouse(); return; }
    ed.addElement(type, { params, label, at: ed.viewport.pointAt(event) });
  });
}
