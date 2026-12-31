// Liste des pièces et réglages de la pièce choisie (atelier 3D).
import { el } from './fields.js';
import { t } from '../i18n.js';
import { PART_DEFAULTS, SHAPES, SHAPE_DEFAULTS, MAX_REPEAT, defaultSmooth } from '../model-parts.js';

export const newPart = shape => ({ shape, size: shape === 'tube' || shape === 'lathe' ? [1, 1, 1] : [.3, shape === 'star' || shape === 'extrude' ? .08 : .3, .3],
  position: [0, shape === 'tube' || shape === 'lathe' ? 0 : .15, 0], color: '#c9ced6', ...structuredClone(SHAPE_DEFAULTS[shape] ?? {}) });

const button = (label, onClick, className = 'ed-button secondary', title = '') => {
  const node = el('button', { type: 'button', className, textContent: label, title });
  node.addEventListener('click', onClick);
  return node;
};

// actions : { select(i), add(shape), duplicate(), remove(), change(fn, { live }), commit() }
export function renderParts(host, work, selected, actions) {
  const shape = el('select', { ariaLabel: t('Forme à ajouter') },
    ...Object.entries(SHAPES).map(([id, label]) => el('option', { value: id, textContent: t(label) })));
  const list = el('ul', { className: 'me-parts', role: 'listbox', ariaLabel: t('Pièces') }, ...work.parts.map((part, i) => {
    const row = el('li', { className: 'me-part', role: 'option', tabIndex: i === selected ? 0 : -1 },
      el('span', { className: 'te-swatch' }),
      el('span', { textContent: part.name || t(SHAPES[part.shape]) }),
      el('small', { textContent: part.repeat ? `× ${part.repeat.count}` : '' }));
    row.firstChild.style.background = part.color ?? PART_DEFAULTS.color;
    row.setAttribute('aria-selected', String(i === selected));
    row.addEventListener('click', () => actions.select(i));
    row.addEventListener('keydown', event => {
      const next = i + ({ ArrowUp: -1, ArrowDown: 1 }[event.key] ?? 0);
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); actions.select(i); }
      else if (next !== i && work.parts[next]) { event.preventDefault(); actions.select(next); host.querySelectorAll('.me-part')[next]?.focus(); }
    });
    return row;
  }));
  const add = button(t('Ajouter'), () => actions.add(shape.value), 'ed-button primary');
  add.dataset.action = 'add-part';
  host.replaceChildren(
    el('p', { className: 'ed-eyebrow', textContent: `${t('PIÈCES')} (${work.parts.length})` }), list,
    el('div', { className: 'me-row' }, shape, add),
    el('div', { className: 'me-row' }, button(t('Dupliquer la pièce'), actions.duplicate), button(t('Retirer la pièce'), actions.remove)));
}

export function renderPartFields(host, part, actions) {
  host.replaceChildren();
  if (!part) { host.append(el('p', { className: 'te-help', textContent: t('Cliquez une pièce pour la régler.') })); return; }
  const field = (label, control, help) => el('label', { className: 'te-field me-field' },
    el('span', { className: 'ed-field-label', textContent: label }), control, help ? el('small', { className: 'te-help', textContent: help }) : null);
  // « input » modifie en direct (une seule entrée d'historique), « change » la valide.
  const live = (input, apply) => {
    input.addEventListener('input', () => { if (input.type !== 'number' || input.value !== '' && input.checkValidity()) actions.change(p => apply(p, input), { live: true }); });
    input.addEventListener('change', () => actions.commit());
    return input;
  };
  const number = (value, attrs, apply) => live(el('input', { type: 'number', value: String(value), ...attrs }), (p, input) => apply(p, Number(input.value)));
  const triple = (label, key, attrs, names) => el('div', { className: 'te-field me-field', role: 'group', ariaLabel: label },
    el('span', { className: 'ed-field-label', textContent: label }),
    el('div', { className: 'me-triple' }, ...[0, 1, 2].map(i => {
      const input = number((part[key] ?? PART_DEFAULTS[key])[i], attrs, (p, value) => { p[key] = [...(p[key] ?? PART_DEFAULTS[key])]; p[key][i] = value; });
      input.title = names[i]; input.setAttribute('aria-label', `${label} : ${names[i]}`); input.dataset.field = `${key}-${i}`;
      return input;
    })));
  const color = key => {
    const palette = ['#e2d5b9', '#b87950', '#586f64', '#71858e', '#96574c', '#d7aa62'];
    const input = live(el('input', { type: 'color', value: part[key] ?? PART_DEFAULTS[key], ariaLabel: t('Couleur') }), (p, node) => { p[key] = node.value; });
    const swatches = el('div', { className: 'me-swatches', role: 'group', ariaLabel: t('Couleurs rapides') }, ...palette.map(color => {
      const node = el('button', { type: 'button', className: 'me-swatch', ariaLabel: t('Choisir {color}', { color }), title: color });
      node.style.setProperty('--swatch', color);
      node.setAttribute('aria-pressed', String(color === input.value.toLowerCase()));
      node.addEventListener('click', () => {
        input.value = color;
        for (const swatch of swatches.children) swatch.setAttribute('aria-pressed', String(swatch.dataset.color === color));
        actions.change(p => { p[key] = color; }, { live: true }); actions.commit();
      });
      node.dataset.color = color;
      return node;
    }));
    input.addEventListener('change', () => { for (const swatch of swatches.children) swatch.setAttribute('aria-pressed', String(swatch.dataset.color === input.value.toLowerCase())); });
    return el('div', { className: 'me-color' }, input, swatches);
  };
  const slider = (label, key, min, max, step, fallback = PART_DEFAULTS[key]) =>
    field(label, live(el('input', { type: 'number', min, max, step, value: String(part[key] ?? fallback), ariaLabel: label }), (p, input) => { p[key] = Number(input.value); }));
  const points = (label, key, help) => {
    const area = el('textarea', { rows: 6, spellcheck: false, value: (part[key] ?? []).map(point => point.join(' ')).join('\n') });
    area.addEventListener('change', () => {
      const value = area.value.split('\n').map(line => line.trim()).filter(Boolean).map(line => line.split(/[\s;]+/).map(v => Number(v.replace(',', '.'))));
      actions.change(p => { p[key] = value; });
    });
    return field(label, area, help);
  };
  const axes = [t('gauche-droite (x)'), t('hauteur (y)'), t('profondeur (z)')];

  const name = live(el('input', { type: 'text', value: part.name ?? '', maxLength: 40 }), (p, input) => { p.name = input.value || undefined; });
  const smooth = el('input', { type: 'checkbox', checked: part.smooth ?? defaultSmooth(part.shape) });
  smooth.addEventListener('change', () => actions.change(p => { p.smooth = smooth.checked; }));
  const rows = [field(t('Nom de la pièce'), name)];
  if (!['tube', 'lathe'].includes(part.shape)) rows.push(triple(t('Dimensions (m)'), 'size', { min: .001, max: 50, step: .01 }, axes));
  rows.push(triple(t('Position (m)'), 'position', { min: -100, max: 100, step: .01 }, axes),
    triple(t('Rotation (°)'), 'rotation', { min: -3600, max: 3600, step: 5 }, ['x', 'y', 'z']),
    field(t('Couleur'), color('color')), slider(t('Rugosité'), 'roughness', 0, 1, .05), slider(t('Métal'), 'metalness', 0, 1, .05),
    field(t('Couleur lumineuse'), color('emissive'), t('Noir = la pièce n’émet pas de lumière.')),
    slider(t('Intensité lumineuse'), 'emissiveIntensity', 0, 10, .1));
  if (['box', 'cylinder'].includes(part.shape)) rows.push(slider(t('Arrondi des arêtes (m)'), 'bevel', 0, .2, .005));
  if (!['box', 'plane', 'star', 'extrude', 'tube'].includes(part.shape)) {
    rows.push(field(t('Finesse (segments)'), number(part.segments ?? PART_DEFAULTS.segments, { min: 3, max: 128, step: 1 }, (p, v) => { p.segments = v; })));
  }
  if (!['box', 'plane', 'star', 'extrude'].includes(part.shape)) rows.push(el('label', { className: 'me-check' }, smooth, el('span', { textContent: t('Surface lissée') })));
  if (part.shape === 'star') rows.push(
    field(t('Branches'), number(part.sides ?? 5, { min: 3, max: 32, step: 1 }, (p, v) => { p.sides = v; })),
    slider(t('Creux des branches'), 'inner', .05, .95, .01, .45));
  if (part.shape === 'tube') rows.push(field(t('Rayon du tube (m)'), number(part.radius ?? .02, { min: .001, max: 5, step: .005 }, (p, v) => { p.radius = v; })),
    points(t('Trajet'), 'points', t('Un point par ligne : x y z')));
  if (part.shape === 'lathe') rows.push(points(t('Profil'), 'profile', t('Un point par ligne, de bas en haut : rayon hauteur')));
  if (part.shape === 'extrude') rows.push(points(t('Contour'), 'outline', t('Un point par ligne : x z')));

  const repeat = part.repeat;
  const mode = el('select', {}, ...[['none', t('Aucune')], ['line', t('En ligne')], ['around', t('En cercle')]]
    .map(([value, textContent]) => el('option', { value, textContent, selected: value === (repeat ? (repeat.around ? 'around' : 'line') : 'none') })));
  mode.addEventListener('change', () => actions.change(p => {
    const count = p.repeat?.count ?? 4;
    if (mode.value === 'none') delete p.repeat;
    else p.repeat = mode.value === 'around' ? { count, around: true } : { count, offset: p.repeat?.offset ?? [(p.size?.[0] ?? .3) * 1.3, 0, 0] };
  }, { fields: true }));
  rows.push(field(t('Répétition'), mode));
  if (repeat) rows.push(field(t('Nombre de copies'), number(repeat.count, { min: 2, max: MAX_REPEAT, step: 1 }, (p, v) => { p.repeat.count = v; })));
  if (repeat && !repeat.around) rows.push(el('div', { className: 'te-field me-field' }, el('span', { className: 'ed-field-label', textContent: t('Décalage (m)') }),
    el('div', { className: 'me-triple' }, ...[0, 1, 2].map(i => {
      const input = number(repeat.offset?.[i] ?? 0, { min: -100, max: 100, step: .01 }, (p, v) => { p.repeat.offset = [...(p.repeat.offset ?? [0, 0, 0])]; p.repeat.offset[i] = v; });
      input.setAttribute('aria-label', `${t('Décalage (m)')} : ${axes[i]}`);
      return input;
    }))));
  host.append(el('p', { className: 'ed-eyebrow', textContent: t(SHAPES[part.shape]).toUpperCase() }), ...rows);
}
