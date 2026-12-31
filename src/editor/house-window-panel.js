// Réglages d'une fenêtre ou d'une baie dans l'atelier Maison : modèle, dimensions, ouverture, vitrage,
// menuiserie et habillage.
import { t } from '../i18n.js';
import { BAY_MODELS, LIMITS, WINDOW_DECOR_LABELS, faceWidth } from '../house/plan.js';
import { DIRECTION_LABELS, DIVISION_LABELS, FRAME_MATERIALS, FRAME_MATERIAL_LABELS, GLASS_LABELS, HINGE_LABELS, SHUTTER_STYLE_LABELS,
  SURROUND_LABELS, WINDOW_MODELS, WINDOW_OPENING_LABELS, WINDOW_SHAPE_LABELS } from '../window-catalog.js';
import { el } from './fields.js';
import { button, check, chips, colour, hint, section, select, slider } from './house-controls.js';

// Les réglages conditionnels viennent par groupes : la section les reçoit à plat.
const group = (title, ...children) => section(title, ...children.flat(Infinity));

// Ouvrir ou fermer d'un geste : la fenêtre si elle s'ouvre, sinon ses volets ; la porte.
export function toggleOpening(o) {
  if (o.kind === 'door') { o.open = !o.open; return true; }
  if ((o.kind === 'window' || o.kind === 'bay') && o.opening !== 'fixed') { o.open = o.open > 0 ? 0 : o.opening === 'turntilt' ? .7 : 1; return true; }
  if (o.kind === 'window' && o.shutters) { o.shutterOpen = o.shutterOpen > .5 ? 0 : 1; return true; }
  return false;
}

// Toutes les fenêtres, baies, portes et volets d'un plan.
export function setAllOpen(plan, open) {
  for (const o of plan.openings) {
    if (o.kind === 'door') o.open = open;
    else if (o.kind === 'window' || o.kind === 'bay') {
      if (o.opening !== 'fixed') o.open = open ? (o.opening === 'turntilt' ? .7 : .8) : 0;
      if (o.shutters) o.shutterOpen = open ? 1 : 0;
    }
  }
}

export function windowPanel(app, o) {
  const change = (edit, commit = true) => app.change(p => edit(p.openings.find(item => item.id === o.id), p), commit);
  const set = key => (value, commit) => change(item => { item[key] = value; }, commit);
  const width = faceWidth(app.block(), o.face), bay = o.kind === 'bay';
  const dimensions = group(t('Dimensions'),
    slider(t('Largeur'), o.width, { min: .3, max: width, step: .01, unit: 'm' }, set('width')),
    slider(t('Hauteur'), o.height, { min: .3, max: 12, step: .01, unit: 'm' }, set('height')),
    slider(t('Position'), o.x, { min: -width / 2, max: width / 2, step: .01, unit: 'm' }, set('x')),
    slider(t('Allège (bas)'), o.y, { min: 0, max: LIMITS.height - 2, step: .01, unit: 'm' }, set('y')),
    slider(t('Épaisseur du cadre'), o.frameWidth, { min: .02, max: .2, step: .005, unit: 'm' }, set('frameWidth')),
    slider(t('Profondeur du cadre'), o.frameDepth, { min: .05, max: .3, step: .01, unit: 'm' }, set('frameDepth')));

  const moving = o.opening !== 'fixed';
  const opening = group(t('Ouverture'),
    select(t('Mécanisme'), o.opening, Object.entries(WINDOW_OPENING_LABELS), set('opening')),
    moving ? [
      chips(o.open === 0 ? 0 : o.open === 1 ? 1 : null, [[0, 'Fermée'], [.2, 'Entrouverte'], [1, 'Grande ouverte']], value => set('open')(value, true)),
      slider(t('Degré d’ouverture'), o.open, { min: 0, max: 1, step: .01 }, set('open')),
      o.opening === 'casement' || o.opening === 'turntilt' ? select(t('Gonds'), o.hinge, Object.entries(HINGE_LABELS), set('hinge')) : null,
      o.opening === 'casement' || o.opening === 'double' || o.opening === 'turntilt' ? select(t('Sens'), o.direction, Object.entries(DIRECTION_LABELS), set('direction')) : null,
      !bay ? slider(t('Imposte fixe'), o.transom, { min: 0, max: .45, step: .01 }, set('transom')) : null,
      o.opening === 'turntilt' ? hint(t('Jusqu’au quart : bascule d’aération ; au-delà : à la française.')) : null,
      hint(t('Double-clic sur la maison en 3D : ouvrir ou fermer.'))
    ] : null);

  const glazing = group(t('Vitrage'),
    select(t('Type de verre'), o.glassType, Object.entries(GLASS_LABELS), set('glassType')),
    o.glassType === 'tinted' ? colour(t('Teinte du verre'), o.tintColor, set('tintColor')) : null,
    bay ? null : select(t('Petits bois'), o.division, Object.entries(DIVISION_LABELS), set('division')),
    !bay && o.division === 'grid' ? [slider(t('Carreaux en largeur'), o.gridCols, { min: 1, max: 12, step: 1 }, set('gridCols')),
      slider(t('Carreaux en hauteur'), o.gridRows, { min: 1, max: 12, step: 1 }, set('gridRows'))] : null,
    bay ? [slider(t('Carreaux en largeur'), o.cols, { min: 1, max: 40, step: 1 }, set('cols')),
      slider(t('Carreaux en hauteur'), o.rows, { min: 1, max: 5, step: 1 }, set('rows'))] : null);

  const fixedColour = FRAME_MATERIALS[o.material]?.colour;
  const joinery = group(t('Menuiserie'),
    select(t('Matériau'), o.material, Object.entries(FRAME_MATERIAL_LABELS), set('material')),
    fixedColour ? hint(t('Matière naturelle : elle garde sa couleur.')) : colour(t('Encadrement'), o.frame, set('frame')),
    bay ? null : select(t('Entourage'), o.surround, Object.entries(SURROUND_LABELS), set('surround')));

  const dressing = bay ? null : group(t('Habillage'),
    select(t('Décor'), o.decor, Object.entries(WINDOW_DECOR_LABELS), set('decor')),
    check(t('Volets'), o.shutters, set('shutters')),
    o.shutters ? [select(t('Type de volets'), o.shutterStyle, Object.entries(SHUTTER_STYLE_LABELS), set('shutterStyle')),
      slider(t('Volets ouverts'), o.shutterOpen, { min: 0, max: 1, step: .01 }, set('shutterOpen')),
      colour(t('Couleur des volets'), o.shutterColor, set('shutterColor'))] : null,
    check(t('Rideaux'), o.curtains, set('curtains')), check(t('Rebord'), o.sill, set('sill')), check(t('Allumée'), o.lit, set('lit')));

  const models = bay
    ? group(t('Modèle de baie'), chips(null, Object.entries(BAY_MODELS).map(([key, model]) => [key, model.label]), key => change(item => {
      const { label, width: wide, ...model } = BAY_MODELS[key];
      Object.assign(item, { opening: 'fixed', open: 0 }, model, { width: Math.min(wide, width - .2) });
    })))
    : group(t('Modèle de fenêtre'), chips(null, WINDOW_MODELS.map(([label], i) => [i, label]), i => change(item => { Object.assign(item, WINDOW_MODELS[i][1]); })),
      select(t('Forme'), o.shape, Object.entries(WINDOW_SHAPE_LABELS), set('shape')));

  return [models, dimensions, opening, glazing, joinery, dressing].filter(Boolean).map(node => el('div', {}, node));
}
