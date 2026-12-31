// Atelier « Personnaliser » : tous les réglages d'un élément (forme, couleurs, matières, dimensions)
// avec un aperçu tournant, sans toucher à la scène tant qu'on n'a pas appliqué. Le même pour tous les éléments.
import { paramActs } from '../model-effects.js';
import { SEAT_ITEMS, SHAPE_PARAMS, shapeOf } from '../furniture-shape.js';
import { insertScale } from '../real-scale.js';
import { readyModels } from '../ready-models.js';
import { ELEMENT_TYPES } from '../scene-data.js';
import { t } from '../i18n.js';
import { historyFor, writeHistory } from './history-keep.js';
import { History } from './state.js';
import { el, field } from './fields.js';
import { createViewer } from './element-picture.js';
import { groupShapes, swatchOf } from './shapes.js';
import './furniture-builder.css';

const round = value => Math.round(value * 1000) / 1000;

// Une autre variante : même modèle, tirage différent (seed) ou couleurs voisines.
export function randomParams(type, params, random = Math.random) {
  const rules = ELEMENT_TYPES[type].params, next = structuredClone(params);
  for (const [key, rule] of Object.entries(rules)) {
    if (key === 'seed') next.seed = Math.floor(random() * (rule.max + 1));
    else if (rule.type === 'color' && key !== 'emissive' && paramActs(type, params, key)) next[key] = `#${Math.floor(random() * 0x1000000).toString(16).padStart(6, '0')}`;
  }
  return next;
}

// « fresh » : l'objet n'est pas encore dans la scène ; on le règle, puis on le pose.
export function openCustomizer(ed, ui, element, { fresh = false } = {}) {
  const type = ELEMENT_TYPES[element.type];
  let params = structuredClone(element.params), size = 1, dirty = false, shooting = false, reframe = true, viewer = null;
  const button = (text, kind = 'secondary') => el('button', { type: 'button', className: `ed-button ${kind}`, textContent: text });
  const close = button(t('Fermer')), apply = button(t(fresh ? 'Poser dans la scène' : 'Appliquer'), 'primary'), copy = button(t('Poser une copie'));
  const reset = button(t('Revenir aux réglages d’origine')), random = button(t('Variante au hasard'));
  const undo = button('↶'), redo = button('↷');
  undo.title = t('Annuler (Ctrl+Z)'); redo.title = t('Rétablir (Ctrl+Y)');
  const canvas = el('canvas', { className: 'fb-canvas', ariaLabel: t('Aperçu') });
  const stage = el('div', { className: 'fb-stage' }, canvas);
  const viewButton = ([name, label]) => {
    const view = el('button', { type: 'button', className: 'ed-mini', textContent: t(label) });
    view.addEventListener('click', () => viewer?.look(name));
    return view;
  };
  const views = el('div', { className: 'fb-views', role: 'group' },
    ...[['threeQuarter', 'Trois quarts'], ['front', 'Face'], ['side', 'Côté']].map(viewButton),
    el('details', { className: 'fb-view-more' }, el('summary', { textContent: t('Autres vues') }),
      el('div', { className: 'fb-view-more-list' }, ...[['back', 'Dos'], ['top', 'Dessus'], ['bottom', 'Dessous']].map(viewButton))));
  const form = el('div', { className: 'fb-form' });
  const title = `${t(fresh ? 'Régler avant de poser' : 'Personnaliser')} · ${element.name ?? t(type.label)}`;
  const dialog = el('dialog', { className: 'ab-dialog fb-dialog ed-customize', ariaLabel: title },
    el('header', { className: 'ab-head' }, el('h2', { textContent: title }), close),
    el('div', { className: 'fb-studio' },
      el('div', { className: 'fb-view' }, stage, views, el('p', { className: 'fb-hint', textContent: t('Glissez pour tourner, molette pour zoomer, clic droit pour déplacer.') })),
      el('div', { className: 'fb-side' }, form,
        el('div', { className: 'ed-actions' }, undo, redo, apply),
        el('details', { className: 'fb-more-actions' }, el('summary', { textContent: t('Autres actions') }),
          el('div', { className: 'ed-actions' }, random, reset, copy)))));
  ui.root.append(dialog);
  copy.hidden = fresh;
  random.hidden = !Object.entries(type.params).some(([key, rule]) => key === 'seed' || (rule.type === 'color' && key !== 'emissive'));

  // Une seule construction à la fois ; les changements arrivés entre-temps en redemandent une.
  async function refresh() {
    dirty = true;
    if (shooting) return;
    shooting = true;
    while (dirty && dialog.open) {
      dirty = false;
      try {
        viewer ??= createViewer(ed.viewport.engine, canvas);
        const frame = reframe; reframe = false;
        await viewer.show({ type: element.type, params: structuredClone(params), model: element.model, tints: element.tints }, frame);
      } catch (error) { console.warn('Aperçu impossible :', error); }
    }
    shooting = false;
  }

  // Annulation : réglages et taille d'ensemble, retrouvés à la réouverture du même élément.
  const snapshot = () => JSON.stringify({ params, size });
  const key = `reglage.${element.id}`;
  const history = fresh ? new History() : historyFor(key, snapshot());
  // Un changement : mémorisé, puis formulaire et aperçu refaits.
  function change(apply, group) {
    history.record(snapshot(), group);
    const item = params.item;
    apply();
    // La forme réglée appartient au modèle : un autre modèle repart de la sienne.
    if (params.item !== item) { delete params.shape; reframe = true; }
    draw(); refresh();
  }
  function travel(way) {
    const previous = history[way](snapshot());
    if (previous === null) return;
    const item = params.item;
    ({ params, size } = JSON.parse(previous));
    reframe ||= params.item !== item;
    draw(); refresh();
  }
  const set = (key, value) => change(() => { params[key] = value; if (key === 'decor') params.design = null; }, key);

  // Modèles prêts du même type : une vignette de couleur par variante.
  function presetRow() {
    const presets = groupShapes(readyModels().filter(model => model.type === element.type
      && (params.item === undefined || model.params.item === params.item))).flatMap(shape => shape.variants).slice(0, 24);
    return presets.length < 2 ? null : el('div', { className: 'mc-swatches' }, ...presets.map(model => {
      const label = [model.label, model.look].filter(Boolean).map(part => t(part)).join(' · '), color = swatchOf(model);
      const node = el('button', { type: 'button', className: color ? 'mc-swatch' : 'ed-mini', title: label, ariaLabel: label, textContent: color ? '' : t(model.look || model.label) });
      if (color) node.style.background = color;
      node.addEventListener('click', () => change(() => {
        delete params.shape;
        params = { ...params, ...structuredClone(model.params) };
      }));
      return node;
    }));
  }

  // Forme réglable (canapés, fauteuils) : un réglage n'est enregistré que s'il diffère du modèle.
  function shapeFields() {
    if (element.type !== 'furniture' || !SEAT_ITEMS.includes(params.item)) return [];
    const current = shapeOf(params.item, params.shape, params.fabric), own = shapeOf(params.item, {}, params.fabric);
    const setShape = (name, value) => change(() => {
      const shape = { ...params.shape };
      if (value === own[name]) delete shape[name]; else shape[name] = value;
      if (Object.keys(shape).length) params.shape = shape; else delete params.shape;
    }, `forme.${name}`);
    // Un réglage sans effet sur cette forme n'est pas montré.
    const acts = name => name === 'armWidth' ? current.armStyle !== 'none' : name === 'legHeight' ? current.legStyle !== 'none' : name === 'nails' ? params.fabric === 'leather' : true;
    return [el('h3', { textContent: t('Forme') }), ...Object.entries(SHAPE_PARAMS).filter(([name]) => acts(name)).map(([name, rule]) => field(name, rule, current[name], {
      label: rule.label, defaultValue: own[name], onReset: () => setShape(name, own[name]), onCommit: value => setShape(name, value)
    }))];
  }

  function draw() {
    const scroll = form.scrollTop, presets = presetRow();
    const fields = Object.entries(type.params).filter(([key, rule]) => rule.type !== 'path' && paramActs(element.type, params, key)).map(([key, rule]) =>
      field(key, type.valueLabels ? { ...rule, labels: type.valueLabels } : rule, params[key], {
        label: type.labels?.[key], defaultValue: element.params[key], onReset: () => set(key, element.params[key]), onCommit: value => set(key, value)
      }));
    const scale = field('size', { type: 'number', min: .25, max: 4, step: .05 }, size, { label: 'Taille d’ensemble', onCommit: value => change(() => { size = value; }, 'taille') });
    form.replaceChildren(...[presets && el('h3', { textContent: t('Modèles') }), presets, el('h3', { textContent: t('Réglages') }), scale, ...fields, ...shapeFields()].filter(Boolean));
    form.scrollTop = scroll;
    undo.disabled = !history.canUndo; redo.disabled = !history.canRedo;
  }

  const scaled = () => element.scale.map(value => round(value * size));
  apply.addEventListener('click', () => {
    if (fresh) {
      // Sans changement de taille, l'éditeur choisit comme pour un clic sur la carte.
      const scale = size === 1 ? undefined : Array(3).fill(round(insertScale(ed.doc, element.type, params) * size));
      ed.addElement(element.type, { params: structuredClone(params), label: element.name, scale });
    } else ed.updateElement(element.id, item => { item.params = structuredClone(params); item.scale = scaled(); }, 'element');
    dialog.close();
  });
  copy.addEventListener('click', () => {
    ed.addElement(element.type, { params: structuredClone(params), model: element.model, tints: element.tints, scale: scaled(), rotation: [...element.rotation] });
    dialog.close();
  });
  reset.addEventListener('click', () => change(() => { params = structuredClone(element.params); size = 1; }));
  random.addEventListener('click', () => change(() => { params = randomParams(element.type, params); }));
  undo.addEventListener('click', () => travel('undo'));
  redo.addEventListener('click', () => travel('redo'));
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    const letter = event.key.toLowerCase();
    if (!(event.ctrlKey || event.metaKey) || (letter !== 'z' && letter !== 'y') || event.target.matches('input[type=text]')) return;
    event.preventDefault();
    travel(letter === 'y' || event.shiftKey ? 'redo' : 'undo');
  });
  const keep = () => { if (!fresh) writeHistory(key, history, snapshot()); };
  const leaving = () => keep();
  addEventListener('pagehide', leaving);
  dialog.addEventListener('close', () => { keep(); removeEventListener('pagehide', leaving); viewer?.dispose(); viewer = null; dialog.remove(); });

  dialog.showModal();
  draw();
  refresh();
}
