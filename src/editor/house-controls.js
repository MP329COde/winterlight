// Petits contrôles de l'atelier Maison. onInput suit le geste, onCommit l'inscrit dans l'historique.
import { el } from './fields.js';
import { t } from '../i18n.js';

export const button = (text, onClick, className = 'hb-btn', title) => {
  const node = el('button', { type: 'button', className, textContent: text, ...(title ? { title } : {}) });
  node.dataset.hbFocus = `button:${text}`;
  node.addEventListener('click', onClick);
  return node;
};
export const row = (label, ...controls) => el('label', { className: 'hb-row' }, el('span', { textContent: label }), ...controls);
// Les enfants peuvent être groupés en tableaux (réglages propres à un type de détail).
export const section = (title, ...children) => el('section', { className: 'hb-section' }, el('h3', { textContent: title }), ...children.flat().filter(Boolean));
export const disclosure = (title, ...children) => el('details', { className: 'hb-disclosure' },
  el('summary', { textContent: title }), el('div', { className: 'hb-disclosure-body' }, ...children.flat().filter(Boolean)));
export const hint = text => el('p', { className: 'hb-hint', textContent: text });

export function slider(label, value, { min, max, step = .05, unit = '' }, onChange) {
  const range = el('input', { type: 'range', min, max, step, value, ariaLabel: label,
    title: t('Faire glisser pour régler ; saisir une valeur précise dans le champ à droite') });
  const number = el('input', { type: 'number', min, max, step, value, className: 'hb-num', ariaLabel: t('{label} — valeur précise', { label }) });
  for (const node of [range, number]) node.dataset.hbFocus = `field:${label}`;
  const commit = node => {
    const raw = Number(node.value);
    if (!Number.isFinite(raw)) { range.value = number.value = String(value); return; }
    const next = Math.max(min, Math.min(max, raw));
    range.value = number.value = String(next);
    onChange(next, true);
  };
  range.addEventListener('input', () => { number.value = range.value; onChange(Number(range.value), false); });
  range.addEventListener('change', () => commit(range));
  number.addEventListener('input', () => {
    const raw = Number(number.value);
    if (number.value !== '' && Number.isFinite(raw) && number.checkValidity()) {
      range.value = number.value;
      onChange(raw, false);
    }
  });
  number.addEventListener('change', () => commit(number));
  return row(unit ? `${label} (${unit})` : label,
    el('div', { className: 'hb-range-control' }, range, number));
}

export function select(label, value, options, onChange) {
  const node = el('select', {}, ...options.map(([key, text]) => el('option', { value: key, textContent: t(text), selected: key === value })));
  node.dataset.hbFocus = `field:${label}`;
  node.addEventListener('change', () => onChange(node.value, true));
  return row(label, node);
}

export function colour(label, value, onChange) {
  const node = el('input', { type: 'color', value, ariaLabel: label });
  node.dataset.hbFocus = `field:${label}`;
  const swatches = ['#e2d5b9', '#b87950', '#586f64', '#71858e', '#96574c', '#d7aa62'].map(color => {
    const swatch = el('button', { type: 'button', className: 'hb-swatch', ariaLabel: t('Choisir {color}', { color }), title: color });
    swatch.dataset.hbFocus = `color:${label}:${color}`;
    swatch.style.setProperty('--swatch', color);
    swatch.setAttribute('aria-pressed', String(color.toLowerCase() === value.toLowerCase()));
    swatch.addEventListener('click', event => { event.preventDefault(); node.value = color; onChange(color, true); for (const other of swatches) other.setAttribute('aria-pressed', String(other === swatch)); });
    return swatch;
  });
  node.addEventListener('input', () => onChange(node.value, false));
  node.addEventListener('change', () => { onChange(node.value, true); for (const swatch of swatches) swatch.setAttribute('aria-pressed', String(swatch.style.getPropertyValue('--swatch') === node.value)); });
  return el('div', { className: 'hb-colour' }, el('span', { className: 'hb-control-label', textContent: label }),
    el('div', { className: 'hb-colour-tools' }, node, el('div', { className: 'hb-swatches', role: 'group', ariaLabel: t('{label} — couleurs rapides', { label }) }, ...swatches)));
}

export function check(label, value, onChange) {
  const node = el('input', { type: 'checkbox', checked: !!value, ariaLabel: label });
  node.dataset.hbFocus = `field:${label}`;
  node.addEventListener('change', () => onChange(node.checked, true));
  return el('label', { className: 'hb-check' }, node, el('span', { textContent: label }));
}

// Grille de choix : [clé, libellé, couleur facultative].
export function chips(value, options, onPick, className = 'hb-chips') {
  return el('div', { className, role: 'group' }, ...options.map(([key, text, color]) => {
    const node = button(t(text), () => onPick(key), 'hb-chip');
    node.dataset.hbFocus = `choice:${key}`;
    node.setAttribute('aria-pressed', String(key === value));
    if (color) { const dot = el('i', { className: 'hb-dot' }); dot.style.background = color; node.prepend(dot); }
    return node;
  }));
}
