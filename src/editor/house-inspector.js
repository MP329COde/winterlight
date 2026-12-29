// Réglages de l'élément choisi sur la façade ; sans sélection, les aides à la composition.
import { t } from '../i18n.js';
import { FACE_LABELS, FEATURE_LABELS, GARLAND_COLOR_LABELS, OPENING_LABELS, WINDOW_DECOR_LABELS, WINDOW_SHAPE_LABELS, faceWidth, spreadWindows } from '../house/plan.js';
import { el } from './fields.js';
import { button, check, chips, colour, hint, section, select, slider } from './house-controls.js';

const DOORS = [['#7d1f24', 'Rouge'], ['#2f5d46', 'Vert'], ['#27435c', 'Bleu'], ['#c9932e', 'Ocre'], ['#efe6d4', 'Blanc'], ['#4a3628', 'Bois']];

// Modèles de fenêtre prêts à appliquer.
export const WINDOW_MODELS = [
  ['Simple', { shape: 'classic', width: .8, height: 1, shutters: false, decor: 'none', curtains: false }],
  ['À volets', { shape: 'classic', width: .7, height: .95, shutters: true, decor: 'none', curtains: false }],
  ['Petits carreaux', { shape: 'georgian', width: .75, height: 1.05, shutters: false, decor: 'none', curtains: false }],
  ['Cintrée à couronne', { shape: 'arched', width: .75, height: 1.15, shutters: false, decor: 'wreath', curtains: false }],
  ['Vitrail en ogive', { shape: 'gothic', width: .6, height: 1.4, shutters: false, decor: 'none', curtains: false, sill: false }],
  ['Œil-de-bœuf', { shape: 'round', width: .6, height: .6, shutters: false, decor: 'none', curtains: false, sill: false }],
  ['Porte-fenêtre', { shape: 'french', width: 1.2, height: 1.9, shutters: false, decor: 'none', curtains: true, sill: false }],
  ['Veillée aux bougies', { shape: 'classic', width: .9, height: 1, shutters: false, decor: 'candles', curtains: true }]
];

function openingPanel(app, o) {
  const set = key => (value, commit) => app.change(p => { p.openings.find(item => item.id === o.id)[key] = value; }, commit);
  const width = faceWidth(app.block(), o.face);
  const like = () => app.change(p => {
    const { id, x, y, block, face, ...style } = p.openings.find(item => item.id === o.id);
    for (const item of p.openings) if (item.kind === o.kind && item.id !== id) Object.assign(item, style);
  }, true);
  return [
    section(t(OPENING_LABELS[o.kind]),
      o.kind === 'window' ? chips(null, WINDOW_MODELS.map(([label], i) => [i, label]), i => app.change(p => { Object.assign(p.openings.find(item => item.id === o.id), WINDOW_MODELS[i][1]); }, true)) : null,
      o.kind === 'window' ? select(t('Forme'), o.shape, Object.entries(WINDOW_SHAPE_LABELS), set('shape')) : null,
      slider(t('Largeur'), o.width, { min: .3, max: Math.min(8, width), unit: 'm' }, set('width')),
      slider(t('Hauteur'), o.height, { min: .3, max: 5, unit: 'm' }, set('height')),
      slider(t('Position'), o.x, { min: -width / 2, max: width / 2, unit: 'm' }, set('x')),
      o.kind === 'window' || o.kind === 'bay' ? slider(t('Allège (bas)'), o.y, { min: 0, max: 12, unit: 'm' }, set('y')) : null,
      o.kind === 'bay' ? slider(t('Carreaux en largeur'), o.cols, { min: 1, max: 10, step: 1 }, set('cols')) : null,
      o.kind === 'bay' ? slider(t('Carreaux en hauteur'), o.rows, { min: 1, max: 5, step: 1 }, set('rows')) : null,
      colour(t('Encadrement'), o.frame, set('frame'))),
    o.kind === 'window' ? section(t('Habillage'),
      select(t('Décor'), o.decor, Object.entries(WINDOW_DECOR_LABELS), set('decor')),
      check(t('Volets'), o.shutters, set('shutters')), o.shutters ? colour(t('Couleur des volets'), o.shutterColor, set('shutterColor')) : null,
      check(t('Rideaux'), o.curtains, set('curtains')), check(t('Rebord'), o.sill, set('sill')), check(t('Allumée'), o.lit, set('lit'))) : null,
    o.kind === 'door' || o.kind === 'garage' ? section(t('Couleur'), chips(o.color, DOORS.map(([color, label]) => [color, label, color]), color => set('color')(color, true)),
      colour(t('Autre couleur'), o.color, set('color')),
      o.kind === 'door' ? check(t('Porte ouverte'), o.open, set('open')) : null,
      o.kind === 'door' ? check(t('Couronne'), o.wreath, set('wreath')) : null, o.kind === 'door' ? check(t('Guirlande'), o.garland, set('garland')) : null) : null,
    el('div', { className: 'hb-buttons' }, button(t('Dupliquer'), () => app.duplicate()), button(t('Appliquer à tous les semblables'), like), button(t('Supprimer'), () => app.remove(), 'hb-btn danger'))
  ];
}

function garlandPanel(app, g) {
  const set = key => (value, commit) => app.change(p => { p.garlands.find(item => item.id === g.id)[key] = value; }, commit);
  return [
    section(t('Guirlande'), select(t('Couleur des ampoules'), g.colors, Object.entries(GARLAND_COLOR_LABELS), set('colors')),
      slider(t('Retombée'), g.sag, { min: 0, max: 1, unit: 'm' }, set('sag')), check(t('Branches de sapin'), g.greenery, set('greenery')),
      hint(t('Glissez un point pour le déplacer, ou la guirlande entière.'))),
    el('div', { className: 'hb-buttons' }, button(t('Dupliquer'), () => app.duplicate()), button(t('Supprimer'), () => app.remove(), 'hb-btn danger'))
  ];
}

function featurePanel(app, f) {
  const set = key => (value, commit) => app.change(p => { p.features.find(item => item.id === f.id)[key] = value; }, commit);
  const width = faceWidth(app.block(), f.face);
  return [
    section(t(FEATURE_LABELS[f.kind]),
      slider(t('Largeur'), f.width, { min: .3, max: 10, unit: 'm' }, set('width')),
      f.kind === 'chimney' ? [slider(t('Gauche/droite'), f.x, { min: -.9, max: .9 }, set('x')), slider(t('Avant/arrière'), f.z, { min: -.9, max: .9 }, set('z')),
        slider(t('Hauteur'), f.height, { min: .3, max: 3, unit: 'm' }, set('height'))] : null,
      f.kind !== 'chimney' ? slider(t('Position'), f.x, { min: -width / 2, max: width / 2, unit: 'm' }, set('x')) : null,
      f.kind === 'porch' || f.kind === 'balcony' ? [slider(t('Hauteur du plancher'), f.y, { min: .5, max: 12, unit: 'm' }, set('y')), slider(t('Avancée'), f.depth, { min: .2, max: 3, unit: 'm' }, set('depth'))] : null,
      f.kind === 'dormer' ? slider(t('Hauteur'), f.height, { min: .3, max: 2, unit: 'm' }, set('height')) : null),
    el('div', { className: 'hb-buttons' }, button(t('Dupliquer'), () => app.duplicate()), button(t('Supprimer'), () => app.remove(), 'hb-btn danger'))
  ].map(node => node);
}

function facadePanel(app) {
  const block = app.block(), face = app.face, level = block.height / block.floors;
  const spread = count => app.change(p => {
    p.openings = p.openings.filter(o => o.block !== block.id || o.face !== face);
    for (let floor = 0; floor < block.floors; floor++) {
      p.openings.push(...spreadWindows(block, face, floor, { ...(count ? { count } : {}), ...WINDOW_MODELS[app.model][1], height: Math.min(level - .4, WINDOW_MODELS[app.model][1].height), door: face === 'front' }));
    }
    app.selection = null;
  }, true);
  const copy = target => app.change(p => {
    p.openings = p.openings.filter(o => o.block !== block.id || o.face !== target);
    p.openings.push(...p.openings.filter(o => o.block === block.id && o.face === face && o.kind !== 'door').map(({ id, ...o }) => ({ ...o, face: target })));
  }, true);
  const clear = () => app.change(p => {
    for (const key of ['openings', 'garlands']) p[key] = p[key].filter(o => o.block !== block.id || o.face !== face);
  }, true);
  return [
    section(t('Fenêtre à poser'), chips(app.model, WINDOW_MODELS.map(([label], i) => [i, label]), i => { app.model = i; app.setTool('window'); })),
    section(`${t('Façade')} ${t(FACE_LABELS[face]).toLowerCase()}`,
      hint(t('Remplir d’un coup, avec la fenêtre choisie ci-dessus :')),
      el('div', { className: 'hb-buttons' }, button(t('Automatique'), () => spread()), ...[2, 3, 4, 5].map(n => button(String(n), () => spread(n)))),
      hint(t('Recopier les ouvertures sur :')),
      el('div', { className: 'hb-buttons' }, ...Object.entries(FACE_LABELS).filter(([key]) => key !== face).map(([key, label]) => button(t(label), () => copy(key)))),
      button(t('Vider la façade'), clear, 'hb-btn danger')),
    section(t('Au clavier'), hint(t('Flèches : déplacer (Maj : plus vite). Suppr : supprimer. Ctrl+D : dupliquer. Ctrl+Z : annuler. Alt : sans aimantation.')))
  ];
}

export function inspector(app) {
  const item = app.selected();
  if (!item) return facadePanel(app);
  if (app.selection.type === 'openings') return openingPanel(app, item);
  if (app.selection.type === 'garlands') return garlandPanel(app, item);
  return featurePanel(app, item);
}
