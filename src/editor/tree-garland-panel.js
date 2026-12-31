// Guirlandes d'un sapin : type, trajet, couleurs, lumières et programme de clignotement.
import { GARLAND_PATHS, GARLAND_TYPES, MAX_GARLANDS, cleanGarland } from '../tree-design.js';
import { BULB_SHAPES, BLINKS } from '../garland-wire.js';
import { ELEMENT_TYPES } from '../scene-data.js';
import { PROGRAM_PRESETS, defaultProgram } from '../blink-program.js';
import { openBlinkEditor } from './blink-editor.js';
import { button, colorInput, section, select, slider } from './tree-decor-panel.js';
import { el } from './fields.js';
import { t } from '../i18n.js';

// Guirlandes prêtes : un clic l'ajoute, réglages ensuite libres.
export const TREE_GARLAND_PRESETS = [
  ['Lumières chaudes', { type: 'lights', bulbColors: ['#ffc27b'], turns: 9, density: 14, reach: .9 }],
  ['Multicolore chenillard', { type: 'lights', bulbColors: ['#ff2a20', '#20ff4a', '#2a5cff', '#ffa31a'], turns: 8, blink: 'chase', bulb: 'globe' }],
  ['Rideau de glace', { type: 'lights', path: 'drops', turns: 16, bulb: 'snowflake', bulbColors: ['#dff0ff'], blink: 'sparkle' }],
  ['Perles d’or', { type: 'beads', colors: ['#d7a23c'], path: 'swags', turns: 6 }],
  ['Perles givrées', { type: 'beads', colors: ['#f4fbff', '#a8cfe8'], turns: 7 }],
  ['Brillante argent', { type: 'tinsel', colors: ['#cfd4dc'], turns: 5 }],
  ['Brillante deux tons', { type: 'tinsel', colors: ['#b01822', '#d7a23c'], turns: 5 }],
  ['Ruban velours', { type: 'ribbon', colors: ['#8c1420', '#d7a23c'], turns: 4 }],
  ['Sucre d’orge', { type: 'rope', colors: ['#c4121f', '#ffffff'], turns: 5 }],
  ['Pop-corn et airelles', { type: 'popcorn', colors: ['#f6ecd2', '#f6ecd2', '#f6ecd2', '#a80f1c'], path: 'swags', turns: 6 }],
  ['Chaîne de papier', { type: 'paperchain', colors: ['#b3202a', '#1f6b3a', '#f2ead8', '#c9932e'], path: 'swags', turns: 4 }],
  ['Pompons', { type: 'pompoms', colors: ['#b3202a', '#f2ead8', '#2d5a45'], turns: 5 }],
  ['Baies rouges', { type: 'berries', colors: ['#a3121c'], turns: 6 }],
  ['Étoiles filantes', { type: 'stars', colors: ['#f0c050'], path: 'drops', turns: 10 }],
  ['Carillon', { type: 'bells', colors: ['#d7a23c', '#9a1016'], turns: 4 }],
  ['Agrumes', { type: 'oranges', path: 'swags', turns: 5 }],
  ['Fanions de fête', { type: 'pennants', colors: ['#e0207a', '#18b8d8', '#e8b818'], path: 'swags', turns: 4 }],
  ['Cercles lumineux', { type: 'lights', path: 'rings', turns: 7, bulbColors: ['#ffc27b', '#ff5a4a'], blink: 'wave' }]
];

export function garlandSection({ design, change, tool, setTool, render }) {
  const list = design().garlands, spec = list[tool.garland];
  const labels = ELEMENT_TYPES.stringlights.valueLabels;
  const table = values => Object.fromEntries(values.map(v => [v, labels[v] ?? v]));
  const set = (patch, key) => change(next => { Object.assign(next.garlands[tool.garland], patch); }, key ?? `garland:${tool.garland}:${Object.keys(patch)}`);
  const setNow = patch => { set(patch); render(); };

  const add = el('select', { ariaLabel: t('Ajouter une guirlande'), disabled: list.length >= MAX_GARLANDS },
    el('option', { value: '', textContent: t('+ Ajouter une guirlande…') }),
    ...TREE_GARLAND_PRESETS.map(([label], i) => el('option', { value: i, textContent: t(label) })));
  add.dataset.deco = 'add-garland';
  add.addEventListener('change', () => {
    if (add.value === '') return;
    change(next => { next.garlands.push(cleanGarland(structuredClone(TREE_GARLAND_PRESETS[Number(add.value)][1]))); });
    setTool({ garland: design().garlands.length - 1 });
  });
  const rows = list.map((g, i) => {
    const row = button(GARLAND_TYPES[g.type], () => setTool({ garland: tool.garland === i ? -1 : i, ...(tool.mode === 'draw' ? { mode: 'place' } : {}) }),
      { pressed: tool.garland === i, className: 'td-garland' });
    row.prepend(...g.colors.slice(0, 3).map(color => { const dot = el('i'); dot.style.background = g.type === 'lights' ? g.bulbColors[0] : color; return dot; }));
    row.dataset.garland = i;
    return row;
  });
  if (!spec) return section('Guirlandes', ...rows, add);

  // Palette courte et libre : on ajoute ou retire des couleurs.
  const colors = (label, key, values) => el('div', { className: 'td-line' }, el('span', { textContent: t(label) }), el('span', { className: 'td-palette' },
    ...values.map((value, i) => {
      const input = el('input', { type: 'color', value, ariaLabel: `${t(label)} ${i + 1}` });
      input.dataset.deco = `${key}:${i}`;
      input.addEventListener('change', () => setNow({ [key]: values.map((v, k) => (k === i ? input.value : v)) }));
      return input;
    }),
    button('+', () => setNow({ [key]: [...values, '#ffffff'] }), { title: 'Ajouter une couleur', disabled: values.length >= 8 }),
    button('−', () => setNow({ [key]: values.slice(0, -1) }), { title: 'Retirer une couleur', disabled: values.length <= 1 })));

  const lit = spec.lit || spec.type === 'lights';
  const lamp = el('input', { type: 'checkbox', checked: lit, disabled: spec.type === 'lights' });
  lamp.dataset.deco = 'lit';
  lamp.addEventListener('change', () => setNow({ lit: lamp.checked }));

  const programButton = button(spec.program && spec.blink === 'program' ? 'Modifier mon programme' : 'Créer mon programme', async () => {
    const program = await openBlinkEditor(spec.program ?? PROGRAM_PRESETS.find(p => p.id === spec.blink)?.program ?? defaultProgram(), { colors: spec.bulbColors });
    if (program) setNow({ blink: 'program', program });
  }, { className: 'ed-button secondary' });
  programButton.dataset.deco = 'program';

  const drawing = tool.mode === 'draw';
  const route = spec.path === 'free' ? el('div', { className: 'td-actions' },
    button(drawing ? 'Terminer le tracé' : 'Tracer sur le sapin', () => setTool({ mode: drawing ? 'place' : 'draw' }), { pressed: drawing }),
    button('Retirer le dernier point', () => setNow({ points: spec.points.slice(0, -1) }), { disabled: !spec.points.length }),
    button('Effacer le tracé', () => setNow({ points: [] }), { disabled: !spec.points.length }),
    el('small', { className: 'te-help', textContent: t('{n} points. Cliquez le sapin, et tournez la vue pour passer derrière.', { n: spec.points.length }) })) : null;

  const shape = spec.path === 'free' ? [] : [
    slider('Du bas', spec.from, .05, .95, .01, v => set({ from: v }), 'from'),
    slider('Jusqu’en haut', spec.to, .05, .95, .01, v => set({ to: v }), 'to'),
    slider({ drops: 'Nombre de retombées', rings: 'Nombre de cercles' }[spec.path] ?? 'Nombre de tours', spec.turns, 1, spec.path === 'drops' ? 24 : 16, .5, v => set({ turns: v }), 'turns'),
    slider('Point de départ', spec.phase, 0, 1, .02, v => set({ phase: v }), 'phase')
  ];

  return section('Guirlandes', ...rows, add, el('div', { className: 'td-editor' },
    select('Matière', GARLAND_TYPES, spec.type, type => setNow({ type, lit: type === 'lights' ? true : spec.lit }), 'type'),
    select('Trajet', GARLAND_PATHS, spec.path, path => { set({ path }); setTool({ mode: path === 'free' && spec.points.length < 2 ? 'draw' : 'place' }); }, 'path'),
    route, ...shape,
    slider('Retombée', spec.sag, 0, 1.5, .05, v => set({ sag: v }), 'sag'),
    slider('Écart du sapin', spec.reach, .6, 1.2, .01, v => set({ reach: v }), 'reach'),
    spec.type === 'lights' ? null : slider('Grosseur', spec.size, .4, 2.5, .05, v => set({ size: v }), 'size'),
    spec.type === 'lights' || spec.type === 'oranges' ? null : colors('Couleurs', 'colors', spec.colors),
    el('label', { className: 'td-line' }, el('span', { textContent: t('Avec des lumières') }), lamp),
    ...(lit ? [
      select('Forme des ampoules', table(BULB_SHAPES), spec.bulb, bulb => setNow({ bulb }), 'bulb'),
      colors('Couleurs des ampoules', 'bulbColors', spec.bulbColors),
      slider('Ampoules', spec.density, 3, 36, 1, v => set({ density: v }), 'density'),
      slider('Taille des ampoules', spec.bulbSize, .4, 2.5, .05, v => set({ bulbSize: v }), 'bulbSize'),
      select('Clignotement', table(BLINKS), spec.blink, blink => setNow({ blink, ...(blink === 'program' && !spec.program ? { program: defaultProgram() } : {}) }), 'blink'),
      programButton,
      slider('Vitesse', spec.speed, .2, 4, .1, v => set({ speed: v }), 'speed')
    ] : []),
    el('div', { className: 'td-actions' },
      button('Retirer cette guirlande', () => { change(next => { next.garlands.splice(tool.garland, 1); }); setTool({ garland: -1, mode: 'place' }); }),
      button('Dupliquer', () => { change(next => { next.garlands.push({ ...structuredClone(spec), phase: (spec.phase + .5) % 1 }); }); setTool({ garland: design().garlands.length - 1 }); }, { disabled: list.length >= MAX_GARLANDS }))));
}
