// Palette de commandes (Ctrl+K) : toutes les actions de l'éditeur, cherchables au clavier.
import { el } from './fields.js';
import { t } from '../i18n.js';
import { keyLabel } from './key-labels.js';

export const fold = text => String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Chaque mot de la requête doit apparaître ; les libellés qui commencent par la requête passent devant.
export function searchCommands(commands, query, limit = 60) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const start = words.join(' ');
  return commands
    .map((command, index) => ({ command, index, text: fold(`${command.label} ${command.group}`) }))
    .filter(item => words.every(word => item.text.includes(word)))
    .sort((a, b) => Number(!a.text.startsWith(start)) - Number(!b.text.startsWith(start)) || a.index - b.index)
    .slice(0, limit).map(item => item.command);
}

export function createPalette(root, getCommands) {
  const input = el('input', { type: 'text', className: 'ed-palette-input', placeholder: t('Chercher une commande, un élément, une scène…'), ariaLabel: t('Chercher une commande') });
  const list = el('ul', { className: 'ed-palette-list', role: 'listbox' });
  const dialog = el('dialog', { className: 'ed-palette', ariaLabel: t('Palette de commandes') }, input, list);
  root.append(dialog);
  let commands = [], shown = [], active = 0;

  function highlight(index) {
    if (!shown.length) return;
    active = (index + shown.length) % shown.length;
    [...list.children].forEach((row, i) => row.setAttribute('aria-selected', String(i === active)));
    list.children[active].scrollIntoView({ block: 'nearest' });
  }
  function render() {
    shown = searchCommands(commands, input.value);
    list.replaceChildren(...(shown.length ? shown.map((command, index) => {
      const row = el('li', { className: 'ed-palette-row', role: 'option' }, el('small', { textContent: command.group }),
        el('span', { textContent: command.label }), command.keys ? el('kbd', { textContent: keyLabel(command.keys) }) : null);
      row.addEventListener('pointermove', () => highlight(index));
      row.addEventListener('click', () => run(command));
      return row;
    }) : [el('li', { className: 'ed-hint', textContent: t('Aucune commande') })]));
    if (shown.length) highlight(0);
  }
  function run(command) {
    if (!command) return;
    dialog.close();
    command.run();
  }
  input.addEventListener('input', render);
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'ArrowDown') { event.preventDefault(); highlight(active + 1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); highlight(active - 1); }
    else if (event.key === 'Enter') { event.preventDefault(); run(shown[active]); }
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); dialog.close(); }
  });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  return {
    get open() { return dialog.open; },
    show() {
      if (dialog.open || document.querySelector('dialog[open]')) return;
      commands = getCommands(); input.value = ''; render(); dialog.showModal(); input.focus();
    },
    close() { dialog.close(); }
  };
}
