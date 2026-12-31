// Réglages de l'élément choisi sur la façade ; sans sélection, les aides à la composition.
import { t } from '../i18n.js';
import { FEATURE_LABELS, GARLAND_COLOR_LABELS, LIMITS, OPENING_LABELS, faceWidth } from '../house/plan.js';
import { windowPanel } from './house-window-panel.js';
import { el } from './fields.js';
import { button, check, chips, colour, disclosure, hint, row, section, select, slider } from './house-controls.js';
import { EXTRA_FEATURES } from '../house/feature-catalog.js';

const DOORS = [['#7d1f24', 'Rouge'], ['#2f5d46', 'Vert'], ['#27435c', 'Bleu'], ['#c9932e', 'Ocre'], ['#efe6d4', 'Blanc'], ['#4a3628', 'Bois']];

function openingPanel(app, o) {
  const set = key => (value, commit) => app.change(p => { p.openings.find(item => item.id === o.id)[key] = value; }, commit);
  const width = faceWidth(app.block(), o.face);
  const like = () => app.change(p => {
    const { id, x, y, block, face, ...style } = p.openings.find(item => item.id === o.id);
    for (const item of p.openings) if (item.kind === o.kind && item.id !== id) Object.assign(item, style);
  }, true);
  const actions = disclosure(t('Actions sur cet élément'), el('div', { className: 'hb-buttons' },
    button(t('Dupliquer'), () => app.duplicate()), button(t('Appliquer à tous les semblables'), like), button(t('Supprimer'), () => app.remove(), 'hb-btn danger')));
  if (o.kind === 'window' || o.kind === 'bay') return [...windowPanel(app, o), actions];
  return [
    section(t(OPENING_LABELS[o.kind]),
      slider(t('Largeur'), o.width, { min: .3, max: width, step: .01, unit: 'm' }, set('width')),
      slider(t('Hauteur'), o.height, { min: .3, max: 12, step: .01, unit: 'm' }, set('height')),
      slider(t('Position'), o.x, { min: -width / 2, max: width / 2, step: .01, unit: 'm' }, set('x')),
      colour(t('Encadrement'), o.frame, set('frame'))),
    o.kind === 'door' || o.kind === 'garage' ? section(t('Couleur'), chips(o.color, DOORS.map(([color, label]) => [color, label, color]), color => set('color')(color, true)),
      colour(t('Autre couleur'), o.color, set('color')),
      o.kind === 'door' ? check(t('Porte ouverte'), o.open, set('open')) : null,
      o.kind === 'door' ? check(t('Couronne'), o.wreath, set('wreath')) : null, o.kind === 'door' ? check(t('Guirlande'), o.garland, set('garland')) : null) : null,
    actions
  ];
}

function garlandPanel(app, g) {
  const set = key => (value, commit) => app.change(p => { p.garlands.find(item => item.id === g.id)[key] = value; }, commit);
  return [
    section(t('Guirlande'), select(t('Couleur des ampoules'), g.colors, Object.entries(GARLAND_COLOR_LABELS), set('colors')),
      slider(t('Retombée'), g.sag, { min: 0, max: 1, unit: 'm' }, set('sag')), check(t('Branches de sapin'), g.greenery, set('greenery')),
      hint(t('Glissez un point pour le déplacer, ou la guirlande entière.'))),
    disclosure(t('Actions sur cet élément'), el('div', { className: 'hb-buttons' }, button(t('Dupliquer'), () => app.duplicate()), button(t('Supprimer'), () => app.remove(), 'hb-btn danger')))
  ];
}

// Détails du catalogue : réglages lus dans feature-catalog.js.
function extraPanel(app, f, width, set) {
  const spec = EXTRA_FEATURES[f.kind];
  return [
    section(t(spec.label),
      spec.text !== undefined ? row(t('Texte'), Object.assign(el('input', { type: 'text', maxLength: 24, value: f.text }), { onchange: event => set('text')(event.target.value, true) })) : null,
      spec.sliders.map(([key, label, min, max]) => slider(t(label), f[key], { min, max, unit: 'm' }, set(key))),
      spec.place === 'roof' ? [slider(t('Gauche/droite'), f.x, { min: -.9, max: .9 }, set('x')), slider(t('Avant/arrière'), f.z, { min: -.9, max: .9 }, set('z'))]
        : slider(t('Position'), f.x, { min: -width / 2 - 1, max: width / 2 + 1, unit: 'm' }, set('x')),
      spec.color ? colour(t('Couleur'), f.color, set('color')) : null),
    disclosure(t('Actions sur cet élément'), el('div', { className: 'hb-buttons' }, button(t('Dupliquer'), () => app.duplicate()), button(t('Supprimer'), () => app.remove(), 'hb-btn danger')))
  ];
}

function featurePanel(app, f) {
  const set = key => (value, commit) => app.change(p => { p.features.find(item => item.id === f.id)[key] = value; }, commit);
  const width = faceWidth(app.block(), f.face);
  if (EXTRA_FEATURES[f.kind]) return extraPanel(app, f, width, set);
  return [
    section(t(FEATURE_LABELS[f.kind]),
      slider(t('Largeur'), f.width, { min: .3, max: f.kind === 'chimney' ? 3 : width, unit: 'm' }, set('width')),
      f.kind === 'chimney' ? [slider(t('Gauche/droite'), f.x, { min: -.9, max: .9 }, set('x')), slider(t('Avant/arrière'), f.z, { min: -.9, max: .9 }, set('z')),
        slider(t('Hauteur'), f.height, { min: .3, max: 3, unit: 'm' }, set('height'))] : null,
      f.kind !== 'chimney' ? slider(t('Position'), f.x, { min: -width / 2, max: width / 2, unit: 'm' }, set('x')) : null,
      f.kind === 'porch' || f.kind === 'balcony' ? [slider(t('Hauteur du plancher'), f.y, { min: .5, max: 12, unit: 'm' }, set('y')), slider(t('Avancée'), f.depth, { min: .2, max: 3, unit: 'm' }, set('depth'))] : null,
      f.kind === 'dormer' ? slider(t('Hauteur'), f.height, { min: .3, max: 2, unit: 'm' }, set('height')) : null,
      f.kind === 'bow' ? [slider(t('Bas'), f.y, { min: 0, max: LIMITS.height - 3, unit: 'm' }, set('y')), slider(t('Hauteur'), f.height, { min: 1, max: 6, unit: 'm' }, set('height')), slider(t('Avancée'), f.depth, { min: .2, max: 2, unit: 'm' }, set('depth'))] : null,
      f.kind === 'terrace' ? [slider(t('Avancée'), f.depth, { min: .8, max: 8, unit: 'm' }, set('depth')), slider(t('Épaisseur'), f.height, { min: .1, max: 1.2, unit: 'm' }, set('height'))] : null),
    disclosure(t('Actions sur cet élément'), el('div', { className: 'hb-buttons' }, button(t('Dupliquer'), () => app.duplicate()), button(t('Supprimer'), () => app.remove(), 'hb-btn danger')))
  ].map(node => node);
}

export function inspector(app) {
  const item = app.selected();
  if (!item) return [];
  if (app.selection.type === 'openings') return openingPanel(app, item);
  if (app.selection.type === 'garlands') return garlandPanel(app, item);
  return featurePanel(app, item);
}
