// Les grands outils (dessiner un sapin, assembler des pièces, bibliothèques) s'ouvrent dans une fenêtre
// depuis la scène. Chacun est construit à la première ouverture puis gardé : un travail non enregistré
// s'y retrouve tel quel.
import { t } from '../i18n.js';
import { el } from './fields.js';
import { createTreeEditor } from './tree-editor.js';
import { createModelEditor } from './model-editor.js';
import { createLibraryManager } from './library-manager.js';
import './furniture-builder.css';
import './component-editor.css';

const STUDIOS = {
  trees: { title: 'Dessiner un sapin', create: createTreeEditor },
  objects: { title: 'Assembler un objet', create: createModelEditor },
  libraries: { title: 'Bibliothèques', create: createLibraryManager }
};

export function createStudios(ui, { api, onChange }) {
  const open = new Map();
  function build(kind) {
    const spec = STUDIOS[kind];
    const close = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Fermer') });
    const host = el('div', { className: 'ts-host' });
    const dialog = el('dialog', { className: `ab-dialog fb-dialog ed-studio-window ed-studio-${kind}`, ariaLabel: t(spec.title) },
      el('header', { className: 'ab-head' }, el('h2', { textContent: t(spec.title) }), close), host);
    ui.root.append(dialog);
    const view = spec.create(host, { api, onChange: event => {
      // Poser dans la scène : la fenêtre s'efface pour la montrer.
      if (event.type === 'place') dialog.close();
      onChange(event);
    } });
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.target.closest('dialog') !== dialog || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      view.save?.();
    });
    dialog.addEventListener('close', event => { if (event.target === dialog) view.setActive(false); });
    return { dialog, view };
  }
  return {
    open(kind) {
      if (!open.has(kind)) open.set(kind, build(kind));
      const { dialog, view } = open.get(kind);
      if (!dialog.open) dialog.showModal();
      view.setActive(true);
      return view;
    },
    get dirty() { return [...open.values()].some(({ view }) => view.dirty); }
  };
}
