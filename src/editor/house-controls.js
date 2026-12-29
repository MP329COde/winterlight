// Petits contrôles de l'atelier Maison. onInput suit le geste, onCommit l'inscrit dans l'historique.
import { el } from './fields.js';
import { t } from '../i18n.js';

export const button = (text, onClick, className = 'hb-btn', title) => {
  const node = el('button', { type: 'button', className, textContent: text, ...(title ? { title } : {}) });
  node.addEventListener('click', onClick);
  return node;
};
export const row = (label, ...controls) => el('label', { className: 'hb-row' }, el('span', { textContent: label }), ...controls);
export const section = (title, ...children) => el('section', { className: 'hb-section' }, el('h3', { textContent: title }), ...children);
export const hint = text => el('p', { className: 'hb-hint', textContent: text });

export function slider(label, value, { min, max, step = .05, unit = '' }, onChange) {
  const range = el('input', { type: 'range', min, max, step, value });
  const output = el('input', { type: 'number', min, max, step, value, className: 'hb-num' });
  range.addEventListener('input', () => { output.value = range.value; onChange(Number(range.value), false); });
  range.addEventListener('change', () => onChange(Number(range.value), true));
  output.addEventListener('change', () => { const v = Number(output.value); if (Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v)), true); });
  return row(unit ? `${label} (${unit})` : label, range, output);
}

export function select(label, value, options, onChange) {
  const node = el('select', {}, ...options.map(([key, text]) => el('option', { value: key, textContent: t(text), selected: key === value })));
  node.addEventListener('change', () => onChange(node.value, true));
  return row(label, node);
}

export function colour(label, value, onChange) {
  const node = el('input', { type: 'color', value });
  node.addEventListener('input', () => onChange(node.value, false));
  node.addEventListener('change', () => onChange(node.value, true));
  return row(label, node);
}

export function check(label, value, onChange) {
  const node = el('input', { type: 'checkbox', checked: !!value });
  node.addEventListener('change', () => onChange(node.checked, true));
  return el('label', { className: 'hb-check' }, node, el('span', { textContent: label }));
}

// Grille de choix : [clé, libellé, couleur facultative].
export function chips(value, options, onPick, className = 'hb-chips') {
  return el('div', { className, role: 'group' }, ...options.map(([key, text, color]) => {
    const node = button(t(text), () => onPick(key), 'hb-chip');
    node.setAttribute('aria-pressed', String(key === value));
    if (color) { const dot = el('i', { className: 'hb-dot' }); dot.style.background = color; node.prepend(dot); }
    return node;
  }));
}
