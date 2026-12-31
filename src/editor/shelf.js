// Bibliothèque illustrée (rubrique « Ajouter ») : une seule recherche, des images, clic ou glisser-déposer.
import './shelf.css';
import { ELEMENT_TYPES } from '../scene-data.js';
import { READY_CATEGORIES, readyModels, searchModels } from '../ready-models.js';
import { TREE_MODELS } from '../tree-models.js';
import { el } from './fields.js';
import './busy.css';
import { createMarks, groupShapes, swatchOf } from './shapes.js';
import { picture } from './thumbs.js';
import { icon } from './icons.js';
import { t } from '../i18n.js';

export const DRAG_TYPE = 'application/x-winterlight';
const ESSENTIALS = ['customhouse', 'hearthcustom', 'tree', 'present', 'gift', 'candle', 'light'];
const PAGE = 40;
const GROUPS = [['essentials', 'Essentiels'], ['trees', 'Arbres', ['decorated', 'trees', 'deciduous']],
  ['decor', 'Décorations', ['gifts', 'wreaths', 'strings', 'lights', 'toys', 'table']],
  ['home', 'Maison et meubles', ['village', 'furniture', 'fixtures', 'doors', 'windows', 'timber', 'build']],
  ['outdoor', 'Extérieur', ['yard', 'garden', 'winter']], ['files', 'Mes fichiers']];

function catalogue() {
  const shapes = groupShapes(readyModels(TREE_MODELS));
  const covered = new Set(shapes.flatMap(shape => shape.variants.map(model => model.type)));
  return { shapes, covered };
}

// Famille sans modèle prêt à poser (lumière, murs, toit…) : une carte au nom du type.
const typeShape = type => ({ key: `type:${type}`, plain: true, label: ELEMENT_TYPES[type].label,
  variants: [{ id: `type:${type}`, type, label: ELEMENT_TYPES[type].label, params: {} }] });
const plainTypes = covered => Object.keys(ELEMENT_TYPES).filter(type => type !== 'model' && !ELEMENT_TYPES[type].hidden && !covered.has(type));

// Survol prolongé : l'objet en grand avant de le poser.
function peek(item, anchor, image, name, prefs) {
  let timer, box;
  const hide = () => { clearTimeout(timer); box?.remove(); box = null; };
  anchor.addEventListener('pointerenter', () => {
    hide();
    const { peek: shown = true, peekDelay = 450 } = prefs() ?? {};
    if (!shown) return;
    timer = setTimeout(() => {
      const source = image.tagName === 'IMG' ? image : image.querySelector?.('img');
      if (!source?.src || !item.isConnected) return;
      const rect = anchor.getBoundingClientRect();
      box = el('div', { className: 'sh-peek' }, el('img', { src: source.src, alt: '' }), el('strong', { textContent: name }), el('small', { textContent: t('Cliquez pour le poser, ou glissez-le à l’endroit voulu.') }));
      document.body.append(box);
      box.style.left = `${rect.right + 12}px`;
      box.style.top = `${Math.max(8, Math.min(rect.top, window.innerHeight - box.offsetHeight - 8))}px`;
    }, peekDelay);
  });
  for (const event of ['pointerleave', 'pointerdown', 'dragstart']) anchor.addEventListener(event, hide);
}

function card(ed, shape) {
  let model = shape.variants[0];
  // Une lumière seule n'a rien à photographier : son pictogramme.
  const unseen = shape.variants[0].type === 'light';
  const image = unseen ? el('div', { className: 'sh-icon' }, icon('light', 40)) : el('img', { alt: '', draggable: false });
  const name = t(shape.label);
  const add = el('button', { type: 'button', className: 'sh-card', draggable: true,
    title: `${name} : ${t('cliquez, ou glissez dans la vue')}` }, image, el('span', { textContent: name }));
  add.dataset.add = model.type;
  // Sans finition propre : le nom vient de la variante, numéroté par l'éditeur.
  const payload = () => ({ type: model.type, params: model.params });
  add.addEventListener('click', () => {
    if (model.type === 'customhouse') { ed.openHouse(); return; }
    ed.addElement(model.type, { params: model.params, label: shape.plain ? undefined : name });
    // « à composer » : l'atelier s'ouvre tout de suite sur l'objet qu'on vient de poser.
    if (model.type === 'present' && ed.selection?.kind === 'element') ed.customize(ed.doc.elements.find(element => element.id === ed.selection.id));
  });
  add.addEventListener('dragstart', event => {
    event.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ ...payload(), label: shape.plain ? undefined : name }));
    event.dataTransfer.effectAllowed = 'copy';
  });
  const item = el('li', {}, add);
  // La maison a son atelier, le cadeau à composer s'ouvre après la pose, la lumière n'a rien à montrer.
  if (!unseen && !['customhouse', 'present'].includes(model.type)) {
    const adjust = el('button', { type: 'button', className: 'sh-adjust', title: t('Régler avant de poser'), ariaLabel: `${t('Régler avant de poser')} : ${name}` }, icon('settings', 14));
    adjust.addEventListener('click', () => ed.adjust(model, shape.plain ? undefined : name));
    item.append(adjust);
  }
  // Étoile : la même liste de favoris que le catalogue.
  const favorites = createMarks(localStorage, 'favorites');
  const star = el('button', { type: 'button', className: 'sh-star', textContent: '★', title: t('Favori'), ariaLabel: `${t('Favori')} : ${name}`, ariaPressed: String(favorites.has(shape.key)) });
  star.addEventListener('click', () => { favorites.toggle(shape.key); star.setAttribute('aria-pressed', String(favorites.has(shape.key))); });
  item.append(star);
  peek(item, add, image, name, () => ed.studio?.prefs);
  if (shape.variants.length > 1) {
    const swatches = shape.variants.slice(0, 6).map((variant, i) => {
      const color = swatchOf(variant), label = variant.look ? t(variant.look) : String(i + 1);
      const node = el('button', { type: 'button', className: 'sh-swatch', title: label, ariaLabel: label, ariaPressed: String(!i), textContent: color ? '' : String(i + 1) });
      if (color) node.style.background = color;
      node.addEventListener('click', () => {
        model = variant;
        for (const other of node.parentElement.children) other.setAttribute('aria-pressed', String(other === node));
        if (!unseen) picture(ed, image, model);
      });
      return node;
    });
    item.append(el('div', { className: 'sh-swatches' }, ...swatches));
  }
  if (!unseen) picture(ed, image, model);
  return item;
}

function grid(ed, shapes, limit) {
  const list = el('ul', { className: 'sh-grid' });
  let drawn = 0;
  const more = el('button', { type: 'button', className: 'ed-button secondary lp-wide', textContent: t('Voir plus') });
  const next = () => {
    list.append(...shapes.slice(drawn, drawn += limit).map(shape => card(ed, shape)));
    more.hidden = drawn >= shapes.length;
  };
  more.addEventListener('click', next);
  next();
  return [list, more];
}

// Rubrique sans recherche : pastilles de catégories puis cartes.
export function shelf(ed, redraw, extra) {
  const { shapes, covered } = catalogue();
  const building = plainTypes(covered).filter(type => !ESSENTIALS.includes(type));
  // Six rayons visibles d'un coup ; les familles d'un rayon se suivent, chacune sous son titre.
  const favorites = createMarks(localStorage, 'favorites').list();
  const groups = favorites.length ? [['favorites', 'Favoris'], ...GROUPS] : GROUPS;
  const current = groups.some(([id]) => id === ed.shelfCategory) ? ed.shelfCategory : 'essentials';
  ed.shelfCategory = current;
  const chips = el('div', { className: 'sh-categories', role: 'group', ariaLabel: t('Catégorie') }, ...groups.map(([id, label]) => {
    const node = el('button', { type: 'button', textContent: t(label), ariaPressed: String(id === current) });
    node.dataset.shelf = id;
    node.addEventListener('click', () => { ed.shelfCategory = id; redraw(); });
    return node;
  }));
  if (current === 'files') return [chips, extra()];
  if (current === 'favorites') {
    const all = [...plainTypes(covered), ...ESSENTIALS].map(typeShape).concat(shapes);
    return [chips, ...grid(ed, [...new Map(all.map(shape => [shape.key, shape])).values()].filter(shape => favorites.includes(shape.key)), PAGE)];
  }
  if (current === 'essentials') return [chips, ...grid(ed, ESSENTIALS.map(typeShape), PAGE)];
  const families = GROUPS.find(([id]) => id === current)[2];
  return [chips, ...families.flatMap(family => {
    const shown = family === 'build' ? building.map(typeShape) : shapes.filter(shape => shape.category === family);
    if (!shown.length) return [];
    return [el('h3', { textContent: t(family === 'build' ? 'Construction' : READY_CATEGORIES[family]) }), ...grid(ed, shown, 8)];
  })];
}

// Résultats de recherche : modèles prêts à poser, puis familles dont le nom correspond.
export function shelfResults(ed, query, has) {
  const { covered } = catalogue();
  const found = groupShapes(searchModels(readyModels(TREE_MODELS), query, t));
  const types = plainTypes(covered).filter(type => has(`${t(ELEMENT_TYPES[type].label)} ${ELEMENT_TYPES[type].label}`)).map(typeShape);
  const all = [...types, ...found];
  return all.length ? grid(ed, all, PAGE) : [];
}
