// Panneau de gauche : une rubrique à la fois, choisie sur la bande verticale (rail.js).
import './library-panel.css';
import { ELEMENT_TYPES } from '../scene-data.js';
import { GARLAND_PRESETS, applyPreset } from '../garland-presets.js';
import { placementControls, programButton } from './garland-tool.js';
import { shelf, shelfResults, DRAG_TYPE } from './shelf.js';
import { picture } from './thumbs.js';
import { el } from './fields.js';
import { icon } from './icons.js';
import { fold } from './command-palette.js';
import { displayName, SCENE_SETTINGS, settingFields } from './panels.js';
import { weatherSection } from './weather-presets.js';
import { lightSources } from './light-sources.js';
import { t } from '../i18n.js';

export const LIBRARY_TABS = { add: ['Ajouter', 'plus'], garlands: ['Guirlandes', 'stringlights'], weather: ['Météo', 'snowdrift'], light: ['Lumière', 'light'], objects: ['Objets de la scène', 'eye'], terrain: ['Terrain', 'terrain'], tasks: ['Tâches', 'tasks'], workshops: ['Ateliers', 'cube'] };
export const TAB_SETTINGS = {
  garlands: ['lights', 'lightColor', 'lightAnimation'],
  weather: ['skyMood', 'snow', 'snowStyle', 'snowAmount', 'snowSize', 'snowSpeed', 'snowSway', 'snowColor', 'snowPermanent', 'wind', 'rainAmount', 'lightning', 'clouds', 'cloudModel', 'cloudCover', 'cloudDrift', 'fog', 'fogDensity'],
  light: ['look', 'exposure', 'roomLight', 'roomLightTint', 'moonLight', 'fireStrength', 'fireColor', 'ornamentPalette', 'treeDecor']
};
const button = (text, run, { kind = 'secondary', title = '', className = '', name = '' } = {}) => {
  const node = el('button', { type: 'button', className: `ed-button ${kind} ${className}`.trim(), title }, name ? icon(name, 15) : null, el('span', { textContent: text }));
  node.addEventListener('click', run);
  return node;
};

function modelRow(ed, model) {
  const add = el('button', { type: 'button', className: 'ed-mini', textContent: t('Ajouter') });
  add.addEventListener('click', () => ed.addElement('model', { model: model.path, name: model.name.replace(/\.(glb|gltf)$/i, '') }));
  return el('li', {}, el('span', { className: 'ed-model-name', textContent: model.name, title: model.path }),
    el('small', { textContent: model.bytes < 1024 * 1024 ? `${Math.max(1, Math.round(model.bytes / 1024))} Kio` : `${(model.bytes / 1024 / 1024).toFixed(1)} Mio` }), add);
}

function files(ed) {
  const input = el('input', { type: 'file', accept: '.glb,.gltf', hidden: true, multiple: true });
  input.addEventListener('change', () => { ed.importModels(input.files); input.value = ''; });
  return el('div', { className: 'lp-files' },
    ed.models.length ? el('ul', { className: 'ed-models' }, ...ed.models.map(model => modelRow(ed, model)))
      : el('p', { className: 'ed-hint', textContent: t('Aucun modèle. Déposez un fichier .glb dans la vue ou importez-le.') }),
    button(t('Importer des modèles…'), () => input.click(), { className: 'ed-import' }), input);
}

function actions(ed) {
  return [
    { label: t('Bibliothèque de modèles…'), name: 'cube', run: () => ed.catalog.open() },
    { label: t('Montagnes…'), name: 'mountain', run: () => ed.mountains.open() },
    { label: t('Créer un objet…'), name: 'primitive', run: () => ed.newObject() },
    { label: t('Créer une maison…'), name: 'house', run: () => ed.openHouse() },
    { label: t('Dessiner une guirlande…'), name: 'stringlights', run: () => ed.garland.start() },
    { label: t('Dessiner une clôture…'), name: 'wirefence', run: () => ed.fence.start() },
    { label: t('Dessiner une rivière…'), name: 'river', run: () => ed.river.start() },
    { label: t('Disperser…'), name: 'dice', run: () => ed.scatter(), title: t('Placer d’un coup de nombreux éléments tous différents') },
    { label: t('Aligner des copies…'), name: 'split', run: () => ed.align(), title: t('Répéter l’élément choisi en rangée, en allée ou en cercle') }
  ];
}

// Ateliers : une carte par façon de fabriquer quelque chose.
function workshops(ed) {
  const cards = [
    ['Maison', 'house', 'Façades, toits, intérieur', () => ed.openHouse()],
    ['Meubles et objets', 'furniture', 'Modèles, formes, matières', () => ed.catalog.open('', '', 'create')],
    ['Montagnes', 'mountain', 'Sommets, pics, neige', () => ed.mountains.open()],
    ['Objet à assembler', 'cube', 'À partir de formes simples', () => ed.newObject()],
    ['Décorer un sapin', 'ornament', 'Boules, guirlandes, cime', () => ed.decorateTree()],
    ['Dessiner un sapin', 'tree', 'Silhouette, port, décoration', () => ed.drawTree()],
    ['Bibliothèques', 'cube', 'Partager ou installer des modèles', () => ed.openLibraries()],
    ['Guirlande à la main', 'stringlights', 'Point par point dans la vue', () => ed.garland.start()],
    ['Clôture à la main', 'wirefence', 'Point par point sur le sol', () => ed.fence.start()],
    ['Rivière à la main', 'river', 'De l’amont vers l’aval', () => ed.river.start()],
    ['Disperser', 'dice', 'Beaucoup d’éléments d’un coup', () => ed.scatter()],
    ['Aligner des copies', 'split', 'En rangée, en allée ou en cercle', () => ed.align()]
  ];
  return [el('div', { className: 'lp-cards' }, ...cards.map(([title, name, hint, run]) => {
    const node = el('button', { type: 'button', className: 'lp-card' }, icon(name, 22), el('strong', { textContent: t(title) }), el('small', { textContent: t(hint) }));
    node.dataset.card = title; // clé stable, quelle que soit la langue affichée
    node.addEventListener('click', run);
    return node;
  }))];
}

// Le style se choisit en image : il sert au dessin et à la pose automatique ; une carte glissée dans la vue
// y pose aussitôt cette guirlande.
function garlandStyles(ed, redraw) {
  const defaults = ELEMENT_TYPES.stringlights.defaults;
  const styles = [{ id: '', label: 'Guirlande simple' }, ...GARLAND_PRESETS];
  return el('ul', { className: 'sh-grid', role: 'group', ariaLabel: t('Style de guirlande') }, ...styles.map(preset => {
    const params = preset.id ? applyPreset(structuredClone(defaults), preset.id) : structuredClone(defaults), label = t(preset.label);
    const image = el('img', { alt: '', draggable: false });
    const card = el('button', { type: 'button', className: 'sh-card', draggable: true, ariaPressed: String(ed.garland.preset === preset.id),
      title: `${label} : ${t('cliquez pour choisir ce style, ou glissez dans la vue')}` }, image, el('span', { textContent: label }));
    card.dataset.garlandPreset = preset.id;
    card.addEventListener('click', () => { ed.garland.preset = preset.id; redraw(); });
    card.addEventListener('dragstart', event => event.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ type: 'stringlights', params, label })));
    picture(ed, image, { id: `garland:${preset.id || 'simple'}`, type: 'stringlights', params });
    return el('li', {}, card);
  }));
}

function tabContent(ed, tab, redraw) {
  // Le choix de fichier reste disponible hors de « Mes fichiers » (import programmé, tests).
  if (tab === 'add') return [...shelf(ed, redraw, () => files(ed)), ed.shelfCategory === 'files' ? null : files(ed).querySelector('input'),
    button(t('Tout le catalogue, favoris…'), () => ed.catalog.open(), { className: 'ed-catalog lp-wide', name: 'cube' })];
  if (tab === 'workshops') return workshops(ed);
  if (tab === 'objects') return [];
  if (tab === 'terrain') return [ed.terrain?.render()];
  if (tab === 'tasks') return [ed.tasks?.render()];
  if (tab === 'garlands') {
    const [, , , , garland] = actions(ed);
    return [
      el('h3', { textContent: t('1. Choisir le style') }),
      garlandStyles(ed, redraw),
      el('h3', { textContent: t('2. La poser') }),
      button(t('Dessiner à la main…'), garland.run, { className: 'ed-garland', kind: 'primary', name: garland.name }),
      placementControls(ed),
      el('h3', { textContent: t('Guirlandes de la scène') }),
      ...settingFields(ed, TAB_SETTINGS.garlands),
      programButton(ed.doc.settings.lightProgram, (ed.doc.settings.lightAnimation ?? ed.baseSettings.lightAnimation) === 'program',
        program => ed.mutate(d => { d.settings.lightProgram = program; d.settings.lightAnimation = 'program'; }, 'settings'))
    ];
  }
  return [el('p', { className: 'ed-hint', textContent: t('Les réglages modifiés sont propres à cette scène. La flèche les remet par défaut.') }),
    ...(tab === 'weather' ? [weatherSection(ed)] : [button(t('Comparer à une photo…'), () => ed.comparePhoto(), { name: 'image', className: 'lp-wide' }),
      lightSources(ed, element => displayName(element, ed.doc.elements))]),
    ...settingFields(ed, TAB_SETTINGS[tab])];
}

function results(ed, query) {
  const has = text => fold(text).includes(query);
  const commands = actions(ed).filter(item => has(item.label));
  const models = ed.models.filter(model => has(model.name)).slice(0, 12);
  const settings = Object.entries(TAB_SETTINGS).flatMap(([tab, keys]) => keys.filter(key => SCENE_SETTINGS[key] && has(`${t(SCENE_SETTINGS[key].label)} ${t(LIBRARY_TABS[tab][0])}`)).map(key => ({ tab, key })));
  const found = [
    ...shelfResults(ed, ed.libraryQuery.trim(), has),
    ...commands.map(item => button(item.label, item.run, { className: 'lp-wide', name: item.name })),
    models.length ? el('ul', { className: 'ed-models' }, ...models.map(model => modelRow(ed, model))) : null,
    ...settings.map(({ tab, key }) => button(`${t(LIBRARY_TABS[tab][0])} · ${t(SCENE_SETTINGS[key].label)}`, () => ed.showLibrary(tab, key), { className: 'lp-wide', name: LIBRARY_TABS[tab][1] }))
  ].filter(Boolean);
  return found.length ? found : [el('p', { className: 'ed-hint', textContent: t('Aucun modèle trouvé.') })];
}

export function renderLibrary(ed, root) {
  ed.libraryTab ??= 'add';
  ed.libraryQuery ??= '';
  if (ed.libraryTab !== 'terrain') ed.terrain?.leave();
  root.closest('.ed')?.setAttribute('data-rail', ed.libraryTab);
  const title = root.parentElement?.querySelector(':scope > .ed-eyebrow');
  if (title) title.textContent = t(LIBRARY_TABS[ed.libraryTab][0]).toUpperCase();
  // La saisie et le réglage en cours au clavier ne sont pas perdus à la reconstruction.
  const active = root.contains(document.activeElement) ? document.activeElement : null;
  const keep = active?.classList.contains('lp-search') ? '.lp-search' : active?.closest('[data-field]') ? `[data-field="${active.closest('[data-field]').dataset.field}"] ${active.tagName.toLowerCase()}` : null;
  const search = el('input', { type: 'search', className: 'lp-search', value: ed.libraryQuery, placeholder: t('Chercher : sapin, piano, neige…'), ariaLabel: t('Chercher dans la bibliothèque') });
  const body = el('div', { className: 'lp-body' });
  const draw = () => {
    const query = ed.libraryTab === 'add' ? fold(ed.libraryQuery.trim()) : '';
    body.replaceChildren(...(!ed.doc ? [] : query ? results(ed, query) : tabContent(ed, ed.libraryTab, draw)).filter(Boolean));
  };
  search.addEventListener('input', () => { ed.libraryQuery = search.value; draw(); });
  search.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); ed.libraryQuery = ''; search.value = ''; draw(); search.blur(); } });
  draw();
  const banner = ed.replacing && ed.libraryTab === 'add' ? el('div', { className: 'lp-replace', role: 'status' },
    el('span', { textContent: t('Choisissez ce qui remplacera « {name} ».', { name: ed.replacing.label }) }),
    button(t('Annuler'), () => ed.cancelReplace())) : null;
  root.replaceChildren(...[banner, ed.libraryTab === 'add' ? el('div', { className: 'lp-head' }, search) : null, body].filter(Boolean));
  if (keep) root.querySelector(keep)?.focus({ preventScroll: true });
}
