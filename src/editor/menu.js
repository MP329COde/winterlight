// Menu flottant (clic droit, « Créer », « Plus ») : flèches, Entrée, Échap, clic ailleurs.
import './menu.css';
import { el } from './fields.js';
import { icon } from './icons.js';
import { keyLabel } from './key-labels.js';

let close = null;
export const closeMenu = () => close?.();

// items : { label, run, keys?, hint?, icon?, disabled?, danger? } ; '-' : séparateur ; les vides sont ignorés.
export function openMenu(root, { x, y, items, label = '' }) {
  closeMenu();
  const previous = document.activeElement;
  const list = items.filter(Boolean);
  const menu = el('div', { className: 'ed-menu', role: 'menu', ariaLabel: label }, ...list.map(item => {
    if (item === '-') return el('hr');
    const node = el('button', { type: 'button', role: 'menuitem', className: item.danger ? 'danger' : '', disabled: !!item.disabled },
      item.icon ? icon(item.icon, 15) : el('span'), el('span', { textContent: item.label }), el('kbd', { textContent: keyLabel(item.keys ?? '') }),
      item.hint ? el('small', { textContent: item.hint }) : null);
    node.addEventListener('click', () => { done(false); item.run(); });
    return node;
  }));
  const buttons = () => [...menu.querySelectorAll('button:not(:disabled)')];
  const onKey = event => {
    event.stopImmediatePropagation();
    const all = buttons(), at = all.indexOf(document.activeElement);
    if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); done(); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); all[(at + 1) % all.length]?.focus(); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); all[(at - 1 + all.length) % all.length]?.focus(); }
  };
  const onDown = event => { if (!menu.contains(event.target)) done(false); };
  const onBlur = () => done(false);
  function done(restore = true) {
    close = null;
    removeEventListener('keydown', onKey, true); removeEventListener('pointerdown', onDown, true); removeEventListener('resize', onBlur);
    menu.remove();
    if (restore) previous?.focus?.();
  }
  close = done;
  root.append(menu);
  // Toujours entièrement dans la fenêtre.
  const { offsetWidth: width, offsetHeight: height } = menu;
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, innerHeight - height - 8))}px`;
  addEventListener('keydown', onKey, true); addEventListener('pointerdown', onDown, true); addEventListener('resize', onBlur);
  buttons()[0]?.focus();
  return done;
}
