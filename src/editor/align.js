// Alignement : répète l’élément choisi en rangée, en allée (deux rangées face à face) ou en cercle.
// alignElements est pure (aucun DOM) ; openAlignDialog est l’interface. L’original reste à sa place
// et sert de premier point. Angles en degrés, comme les rotations des éléments.
import { t } from '../i18n.js';

export const ALIGN_MAX = 200;
export const ALIGN_MODES = { line: 'Rangée', alley: 'Allée (deux rangées)', circle: 'Cercle' };

const round = value => Math.round(value * 1000) / 1000 || 0;
const turn = degrees => round(((degrees % 360) + 360) % 360);

// Renvoie les copies à ajouter (sans id ni name), l’original exclu.
export function alignElements(source, { mode = 'line', count = 5, spacing = 1, angle = 0, width = 2, radius = 2 } = {}) {
  if (!source?.position) return [];
  const total = Math.max(1, Math.min(ALIGN_MAX, Math.round(Number(count) || 1)));
  const [x, y, z] = source.position, [rx = 0, ry = 0, rz = 0] = source.rotation ?? [];
  const copy = (px, pz, facing) => {
    const item = structuredClone(source);
    delete item.id; delete item.name;
    item.position = [round(px), y, round(pz)];
    item.rotation = [rx, turn(facing), rz];
    return item;
  };
  const out = [], a = angle * Math.PI / 180;
  if (mode === 'circle') {
    // Centre à gauche de l’original ; chaque copie regarde vers l’extérieur, comme lui.
    const cx = x - radius * Math.sin(ry * Math.PI / 180), cz = z - radius * Math.cos(ry * Math.PI / 180);
    for (let i = 1; i < total; i++) {
      const b = (ry + i * 360 / total) * Math.PI / 180;
      out.push(copy(cx + radius * Math.sin(b), cz + radius * Math.cos(b), ry + i * 360 / total));
    }
    return out;
  }
  // Direction de la rangée : l’axe X d’un élément tourné de `angle`.
  const dx = Math.cos(a) * spacing, dz = -Math.sin(a) * spacing;
  for (let i = 1; i < total; i++) out.push(copy(x + dx * i, z + dz * i, ry));
  if (mode === 'alley') {
    const ox = Math.sin(a) * width, oz = Math.cos(a) * width;
    for (let i = 0; i < total; i++) out.push(copy(x + dx * i + ox, z + dz * i + oz, ry + 180));
  }
  return out;
}

const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(child => child !== null && child !== undefined));
  return node;
};

export function openAlignDialog(ui, { source, label, onApply }) {
  const dialog = ui?.dialog ?? document.body.appendChild(make('dialog', { className: 'ed-dialog' }));
  const field = (text, control) => make('label', { className: 'ed-field' }, make('span', { className: 'ed-field-label', textContent: t(text) }), control);
  const number = (name, value, min, step) => make('input', { type: 'number', name, value: String(value), min: String(min), step: String(step) });
  const mode = make('select', { name: 'mode' }, ...Object.entries(ALIGN_MODES).map(([value, text]) => make('option', { value, textContent: t(text) })));
  const inputs = {
    count: number('count', 5, 2, 1), spacing: number('spacing', 1, 0, .05), angle: number('angle', source.rotation?.[1] ?? 0, -360, 5),
    width: number('width', 2, 0, .1), radius: number('radius', 2, .1, .1)
  };
  const fields = {
    count: field('Nombre par rangée', inputs.count), spacing: field('Espacement (m)', inputs.spacing), angle: field('Direction (°)', inputs.angle),
    width: field('Largeur de l’allée (m)', inputs.width), radius: field('Rayon (m)', inputs.radius)
  };
  const sync = () => {
    fields.spacing.hidden = fields.angle.hidden = mode.value === 'circle';
    fields.radius.hidden = mode.value !== 'circle';
    fields.width.hidden = mode.value !== 'alley';
  };
  mode.addEventListener('change', sync); sync();
  const cancel = make('button', { type: 'button', className: 'ed-button secondary', textContent: t('Annuler') });
  cancel.addEventListener('click', () => dialog.close('cancel'));
  const form = make('form', { method: 'dialog' },
    make('h2', { textContent: t('Aligner des copies') }),
    make('p', { textContent: label }),
    field('Disposition', mode), ...Object.values(fields),
    make('div', { className: 'ed-dialog-actions' }, cancel, make('button', { type: 'submit', className: 'ed-button primary', textContent: t('Aligner'), value: 'ok' })));
  dialog.replaceChildren(form);
  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'ok') return;
    const options = { mode: mode.value };
    for (const [key, input] of Object.entries(inputs)) options[key] = Number(input.value);
    onApply?.(alignElements(source, options));
  }, { once: true });
  dialog.returnValue = '';
  dialog.showModal();
}
