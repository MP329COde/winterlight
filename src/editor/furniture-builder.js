// Atelier « Canapés et fauteuils » : partir d'un modèle existant (vignettes) ou composer le sien
// avec un aperçu, puis le poser dans la scène ou l'appliquer au siège choisi.
import { History } from './state.js';
import { historyFor, writeHistory } from './history-keep.js';
import { paramActs } from '../model-effects.js';
import { readyModels } from '../ready-models.js';
import { ELEMENT_TYPES } from '../scene-data.js';
import { SEAT_ITEMS, SHAPE_PARAMS, shapeOf } from '../furniture-shape.js';
import { t } from '../i18n.js';
import { el, field } from './fields.js';
import { createPhotographer, createViewer } from './element-picture.js';
import './furniture-builder.css';
import { libraryStrip } from './library-strip.js';
import { groupShapes, swatchOf } from './shapes.js';

export const isSeat = element => element?.type === 'furniture' && SEAT_ITEMS.includes(element.params.item);
// Ordre des réglages dans le formulaire ; ceux sans effet sur le siège choisi ne sont pas montrés.
const CONTROLS = ['item', 'fabric', 'color', 'accent', 'wood', 'size', 'festive'];

export function mountFurnitureBuilder(ed, ui) {
  const type = ELEMENT_TYPES.furniture;
  const button = (text, kind = 'secondary') => el('button', { type: 'button', className: `ed-button ${kind}`, textContent: text });
  const close = button(t('Fermer')), models = button(t('Modèles existants')), create = button(t('Créer de zéro'));
  const undo = button('↶'), redo = button('↷');
  undo.title = t('Annuler (Ctrl+Z)'); redo.title = t('Rétablir (Ctrl+Y)');
  const grid = el('ul', { className: 'ab-grid fb-grid' });
  const gallery = el('div', { className: 'ab-scroll' }, grid);
  const stage = el('div', { className: 'fb-stage' });
  let canvas = null;
  const views = el('div', { className: 'fb-views', role: 'group' }, ...Object.entries({ threeQuarter: 'Trois quarts', front: 'Face', side: 'Côté', back: 'Dos', top: 'Dessus', bottom: 'Dessous' }).map(([name, label]) => {
    const view = el('button', { type: 'button', className: 'ed-mini', textContent: t(label) });
    view.addEventListener('click', () => viewer?.look(name));
    return view;
  }));
  const form = el('div', { className: 'fb-form' });
  const place = button(t('Poser dans la scène'), 'primary'), apply = button(t('Appliquer au siège choisi'), 'primary');
  const studio = el('div', { className: 'fb-studio' }, el('div', { className: 'fb-view' }, stage, views,
    el('p', { className: 'fb-hint', textContent: t('Glissez pour tourner, molette pour zoomer, clic droit pour déplacer.') })),
    el('div', { className: 'fb-side' }, form, el('div', { className: 'ed-actions' }, undo, redo, apply, place)));
  const dialog = el('dialog', { className: 'ab-dialog fb-dialog', ariaLabel: t('Canapés et fauteuils') },
    el('header', { className: 'ab-head' }, el('h2', { textContent: t('Canapés et fauteuils') }), close),
    el('div', { className: 'fb-tabs', role: 'tablist', ariaLabel: t('Étapes du fauteuil') }, models, create), gallery, studio);
  const strip = libraryStrip(ed, dialog, 'seats');
  dialog.prepend(strip.node);
  ui.root.append(dialog);

  let params = null, target = null, shooter = null, viewer = null, shooting = false, dirty = false, reframe = false;
  const pictures = new Map();
  let history = new History();
  const key = () => `siege.${target ?? 'nouveau'}`, keep = () => { if (params) writeHistory(key(), history, JSON.stringify(params)); };
  const remember = group => { history.record(JSON.stringify(params), group); };
  function travel(way) {
    const previous = history[way](JSON.stringify(params));
    if (previous === null) return;
    params = JSON.parse(previous); reframe = true; drawForm(); refresh();
  }
  undo.addEventListener('click', () => travel('undo'));
  redo.addEventListener('click', () => travel('redo'));

  async function photograph(photographer, values) {
    return URL.createObjectURL(await photographer.shoot({ type: 'furniture', params: values }));
  }

  // Vue 3D : une seule construction à la fois ; les changements arrivés entre-temps en redemandent une.
  async function refresh() {
    dirty = true;
    if (shooting) return;
    shooting = true;
    while (dirty && dialog.open) {
      dirty = false;
      try {
        if (!viewer) {
          // Un canevas neuf à chaque ouverture : celui d'un contexte libéré ne se réutilise pas.
          canvas = el('canvas', { className: 'fb-canvas', ariaLabel: t('Aperçu du siège') });
          stage.replaceChildren(canvas);
          viewer = createViewer(ed.viewport.engine, canvas);
        }
        const frame = reframe; reframe = false;
        await viewer.show({ type: 'furniture', params: structuredClone(params) }, frame);
      } catch (error) { console.warn('Aperçu impossible :', error); }
    }
    shooting = false;
  }

  // Un réglage de forme n'est enregistré que s'il diffère du modèle.
  function setShape(key, value) {
    remember(`forme.${key}`);
    const shape = { ...params.shape };
    if (value === shapeOf(params.item, {}, params.fabric)[key]) delete shape[key]; else shape[key] = value;
    if (Object.keys(shape).length) params.shape = shape; else delete params.shape;
    drawForm(); refresh();
  }

  function shapeFields() {
    const current = shapeOf(params.item, params.shape, params.fabric), own = shapeOf(params.item, {}, params.fabric);
    // Un réglage sans effet sur cette forme n'est pas montré.
    const acts = key => key === 'armWidth' ? current.armStyle !== 'none' : key === 'legHeight' ? current.legStyle !== 'none' : key === 'nails' ? params.fabric === 'leather' : true;
    return Object.entries(SHAPE_PARAMS).filter(([key]) => acts(key)).map(([key, rule]) => field(key, rule, current[key], {
      label: rule.label, defaultValue: own[key], onReset: () => setShape(key, own[key]), onCommit: value => setShape(key, value)
    }));
  }

  function drawForm() {
    const scroll = form.scrollTop;
    form.replaceChildren(el('h3', { textContent: t('Modèle et matières') }), ...CONTROLS.filter(key => paramActs('furniture', params, key) && (key !== 'accent' || params.festive)).map(key =>
      field(key, { ...type.params[key], labels: type.valueLabels }, params[key], {
        label: type.labels[key],
        onCommit: value => { remember(key); params[key] = value; if (key === 'item') { delete params.shape; reframe = true; } if (['item', 'fabric', 'festive'].includes(key)) drawForm(); refresh(); }
      })), el('h3', { textContent: t('Forme') }), ...shapeFields());
    form.scrollTop = scroll;
    // La liste des formes ne propose que les sièges.
    for (const option of form.querySelectorAll('[data-field="item"] option')) if (!SEAT_ITEMS.includes(option.value)) option.remove();
    apply.hidden = !target;
    undo.disabled = !history.canUndo; redo.disabled = !history.canRedo;
  }

  function show(tab) {
    gallery.hidden = tab !== 'models'; studio.hidden = tab !== 'create';
    for (const [node, selected] of [[models, tab === 'models'], [create, tab === 'create']]) {
      node.setAttribute('role', 'tab'); node.setAttribute('aria-selected', String(selected));
    }
    if (tab === 'create') { drawForm(); refresh(); }
  }

  const nameOf = model => [model.label, model.look].filter(Boolean).map(part => t(part)).join(' · ');

  async function fill() {
    const list = readyModels().filter(model => model.type === 'furniture' && SEAT_ITEMS.includes(model.params.item));
    const picture = async (model, image) => {
      if (!pictures.has(model.id)) {
        await new Promise(requestAnimationFrame);
        if (!dialog.open) return;
        try {
          shooter ??= createPhotographer(ed.viewport.engine);
          pictures.set(model.id, await photograph(shooter, model.params));
        } catch (error) { console.warn('Vignette impossible :', model.id, error); return; }
      }
      if (image.dataset.model === model.id) image.src = pictures.get(model.id);
    };
    // Une carte par forme ; les pastilles changent de tissu ou de couleur.
    const images = groupShapes(list).map(shape => {
      let model = shape.variants[0];
      const image = el('img', { alt: '', draggable: false }), look = el('small');
      const add = el('button', { type: 'button', className: 'mc-card', title: t('Ajouter à la scène') }, image, el('strong', { textContent: t(shape.label) }), look);
      const custom = el('button', { type: 'button', className: 'ed-mini', textContent: t('Personnaliser') });
      const swatches = el('div', { className: 'mc-swatches' }, ...shape.variants.map((variant, i) => {
        const color = swatchOf(variant), label = variant.look ? t(variant.look) : String(i + 1);
        const node = el('button', { type: 'button', className: 'mc-swatch', title: label, ariaLabel: label });
        if (color) node.style.background = color;
        node.addEventListener('click', () => { choose(variant); picture(variant, image); });
        return node;
      }));
      function choose(next) {
        model = next; image.dataset.model = next.id; add.dataset.model = next.id;
        look.textContent = next.look ? t(next.look) : '';
        image.src = pictures.get(next.id) ?? '';
        [...swatches.children].forEach((node, i) => node.setAttribute('aria-pressed', String(shape.variants[i] === next)));
      }
      choose(model);
      add.addEventListener('click', () => { ed.addElement('furniture', { name: nameOf(model), params: model.params }); dialog.close(); });
      custom.addEventListener('click', () => { remember(); params = { ...type.defaults, ...model.params }; reframe = true; show('create'); });
      grid.append(el('li', {}, add, shape.variants.length > 1 ? swatches : null, custom));
      return [model, image];
    });
    for (const [model, image] of images) {
      if (!dialog.open) return;
      await picture(model, image);
    }
  }

  models.addEventListener('click', () => show('models'));
  create.addEventListener('click', () => show('create'));
  place.addEventListener('click', () => { ed.addElement('furniture', { params }); dialog.close(); });
  apply.addEventListener('click', () => { ed.updateElement(target, item => { item.params = structuredClone(params); }, 'element'); dialog.close(); });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    const letter = event.key.toLowerCase();
    if (!(event.ctrlKey || event.metaKey) || (letter !== 'z' && letter !== 'y') || event.target.matches('input[type=text]')) return;
    event.preventDefault();
    travel(letter === 'y' || event.shiftKey ? 'redo' : 'undo');
  });
  addEventListener('pagehide', () => { if (dialog.open) keep(); });
  dialog.addEventListener('close', () => { keep(); shooter?.dispose(); viewer?.dispose(); shooter = viewer = null; stage.replaceChildren(); grid.replaceChildren(); });

  return {
    // Sans argument : la galerie (le siège choisi peut recevoir le réglage). Avec un siège : son réglage.
    open(element) {
      const chosen = element ?? (ed.selection?.kind === 'element' ? ed.doc.elements.find(item => item.id === ed.selection.id) : null);
      const seat = isSeat(chosen) ? chosen : null;
      target = seat?.id ?? null;
      params = { ...type.defaults, item: 'sofa3', festive: false, ...(seat ? seat.params : {}) };
      history = historyFor(key(), JSON.stringify(params));
      reframe = true;
      strip.draw();
      dialog.showModal();
      fill();
      show(element ? 'create' : 'models');
    }
  };
}
