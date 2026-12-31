// Deux outils d'ensemble de la décoration d'un sapin : composer un mélange réparti au hasard, et
// recolorer tout le sapin (boules et guirlandes) d'après une harmonie.
import { FINISHES, MAX_ORNAMENTS, ORNAMENT_SHAPES, PAINTED_SHAPES, scatter } from '../tree-design.js';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { button, section, select, slider } from './tree-decor-panel.js';

const COLORS = ['#b01822', '#d7a23c', '#0f5a34', '#14307a', '#cfd4dc', '#f2efe6', '#dba0ac', '#6a2a9a', '#e86a18', '#18a0a8', '#8a5a2c', '#1c1c22'];
export const HARMONIES = [
  ['Rouge et or', ['#a80f1c', '#d7a23c', '#f2efe6']], ['Blanc et argent', ['#f2efe6', '#cfd4dc', '#eaf4ff']],
  ['Bleu nuit', ['#14307a', '#cfd4dc', '#7fa8d8']], ['Forêt', ['#0f5a34', '#8a5a2c', '#d7a23c']],
  ['Cuivre', ['#b06a3b', '#eed9c4', '#0d6a42']], ['Rose poudré', ['#dba0ac', '#eed9c4', '#9e4058']],
  ['Violet et or', ['#6a2a9a', '#d7a23c', '#dba0ac']], ['Sucre d’orge', ['#c4121f', '#ffffff', '#c4121f']],
  ['Acidulé', ['#e0207a', '#18b8d8', '#e8b818']], ['Noir et or', ['#1c1c22', '#d7a23c', '#f0c870']]
];

const chip = (color, pressed, run) => {
  const node = el('button', { type: 'button', className: 'td-swatch', ariaLabel: color, title: color, ariaPressed: String(pressed) });
  node.style.background = color; node.dataset.color = color;
  node.addEventListener('click', run);
  return node;
};
const toggle = (list, value) => (list.includes(value) ? list.length > 1 ? list.filter(v => v !== value) : list : [...list, value]);

export function mixSection({ design, change, render, mix }) {
  const set = patch => { Object.assign(mix, patch); render(); };
  const build = keep => change(next => {
    // Les formes peintes gardent leurs couleurs naturelles.
    let turn = 0;
    const added = scatter(Math.min(mix.count, MAX_ORNAMENTS - (keep ? next.ornaments.length : 0)), i => {
      const shape = mix.shapes[i % mix.shapes.length];
      const color = PAINTED_SHAPES.has(shape) || shape === 'pinecone' ? '#ffffff' : mix.colors[turn++ % mix.colors.length];
      return { shape, color, finish: mix.finish };
    }, { from: Math.min(mix.from, mix.to), to: Math.max(mix.from, mix.to), seed: keep ? next.ornaments.length + 7 : 1 });
    next.ornaments = keep ? [...next.ornaments, ...added] : added;
  });
  const shapes = el('div', { className: 'td-shapes', role: 'group', ariaLabel: t('Formes du mélange') }, ...Object.entries(ORNAMENT_SHAPES).map(([id, label]) => {
    const node = button(label, () => set({ shapes: toggle(mix.shapes, id) }), { pressed: mix.shapes.includes(id) });
    node.dataset.mixShape = id;
    return node;
  }));
  return section('Mélange sur mesure',
    el('p', { className: 'te-help', textContent: t('Choisissez plusieurs formes et couleurs : elles sont réparties sur tout le sapin.') }),
    shapes,
    el('div', { className: 'td-swatches' }, ...COLORS.map(color => chip(color, mix.colors.includes(color), () => set({ colors: toggle(mix.colors, color) })))),
    select('Finition', FINISHES, mix.finish, finish => set({ finish }), 'mix-finish'),
    slider('Nombre', mix.count, 5, 300, 5, count => { mix.count = count; }, 'mix-count'),
    slider('Du bas', mix.from, .05, .95, .01, from => { mix.from = from; }, 'mix-from'),
    slider('Jusqu’en haut', mix.to, .05, .95, .01, to => { mix.to = to; }, 'mix-to'),
    el('div', { className: 'td-actions' },
      button('Composer le sapin', () => { build(false); render(); }, { className: 'ed-button primary' }),
      button('Ajouter au sapin', () => { build(true); render(); }, { className: 'ed-button secondary', disabled: design().ornaments.length >= MAX_ORNAMENTS })));
}

export function paletteSection({ design, change, render }) {
  const recolor = colors => {
    change(next => {
      // Chaque couleur d'origine prend sa remplaçante : les rythmes de la disposition sont gardés.
      const seen = new Map();
      const swap = color => { if (!seen.has(color)) seen.set(color, colors[seen.size % colors.length]); return seen.get(color); };
      for (const o of next.ornaments) if (!PAINTED_SHAPES.has(o.shape) && o.shape !== 'pinecone') o.color = swap(o.color);
      for (const g of next.garlands) g.colors = g.colors.map((_, i) => colors[i % colors.length]);
    });
    render();
  };
  const empty = !design().ornaments.length && !design().garlands.length;
  return section('Recolorer tout le sapin',
    el('div', { className: 'td-presets' }, ...HARMONIES.map(([label, colors]) => {
      const node = el('button', { type: 'button', className: 'td-preset', disabled: empty },
        el('span', { className: 'td-dots', ariaHidden: 'true' }, ...colors.map(color => { const dot = el('i'); dot.style.background = color; return dot; })),
        el('span', { textContent: t(label) }));
      node.dataset.harmony = label;
      node.addEventListener('click', () => recolor(colors));
      return node;
    })));
}
