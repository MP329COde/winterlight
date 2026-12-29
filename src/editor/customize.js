// Atelier « Personnaliser » : tous les réglages d'un élément (forme, couleurs, matières, dimensions)
// avec un aperçu tournant, sans toucher à la scène tant qu'on n'a pas appliqué.
import { paramActs } from '../model-effects.js';
import { insertScale } from '../real-scale.js';
import { readyModels } from '../ready-models.js';
import { ELEMENT_TYPES } from '../scene-data.js';
import { t } from '../i18n.js';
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
  const canvas = el('canvas', { className: 'fb-canvas', ariaLabel: t('Aperçu') });
  const stage = el('div', { className: 'fb-stage' }, canvas);
  const views = el('div', { className: 'fb-views', role: 'group' }, ...Object.entries({ threeQuarter: 'Trois quarts', front: 'Face', side: 'Côté', back: 'Dos', top: 'Dessus' }).map(([name, label]) => {
    const view = el('button', { type: 'button', className: 'ed-mini', textContent: t(label) });
    view.addEventListener('click', () => viewer?.look(name));
    return view;
  }));
  const form = el('div', { className: 'fb-form' });
  const title = `${t(fresh ? 'Régler avant de poser' : 'Personnaliser')} · ${element.name ?? t(type.label)}`;
  const dialog = el('dialog', { className: 'ab-dialog fb-dialog ed-customize', ariaLabel: title },
    el('header', { className: 'ab-head' }, el('h2', { textContent: title }), close),
    el('div', { className: 'fb-studio' },
      el('div', { className: 'fb-view' }, stage, views, el('p', { className: 'fb-hint', textContent: t('Glissez pour tourner, molette pour zoomer, clic droit pour déplacer.') })),
      el('div', { className: 'fb-side' }, form, el('div', { className: 'ed-actions' }, random, reset, copy, apply))));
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

  const set = (key, value) => { params[key] = value; draw(); refresh(); };

  // Modèles prêts du même type : une vignette de couleur par variante.
  const presets = groupShapes(readyModels().filter(model => model.type === element.type
    && (element.params.item === undefined || model.params.item === element.params.item))).flatMap(shape => shape.variants).slice(0, 24);
  const presetRow = presets.length < 2 ? null : el('div', { className: 'mc-swatches' }, ...presets.map(model => {
    const label = [model.label, model.look].filter(Boolean).map(part => t(part)).join(' · '), color = swatchOf(model);
    const node = el('button', { type: 'button', className: color ? 'mc-swatch' : 'ed-mini', title: label, ariaLabel: label, textContent: color ? '' : t(model.look || model.label) });
    if (color) node.style.background = color;
    node.addEventListener('click', () => { params = { ...params, ...structuredClone(model.params) }; draw(); refresh(); });
    return node;
  }));

  function draw() {
    const scroll = form.scrollTop;
    const fields = Object.entries(type.params).filter(([key, rule]) => rule.type !== 'path' && key !== 'item' && paramActs(element.type, params, key)).map(([key, rule]) =>
      field(key, type.valueLabels ? { ...rule, labels: type.valueLabels } : rule, params[key], {
        label: type.labels?.[key], defaultValue: element.params[key], onReset: () => set(key, element.params[key]), onCommit: value => set(key, value)
      }));
    const scale = field('size', { type: 'number', min: .25, max: 4, step: .05 }, size, { label: 'Taille d’ensemble', onCommit: value => { size = value; } });
    form.replaceChildren(...[presetRow && el('h3', { textContent: t('Modèles') }), presetRow, el('h3', { textContent: t('Réglages') }), scale, ...fields].filter(Boolean));
    form.scrollTop = scroll;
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
  reset.addEventListener('click', () => { params = structuredClone(element.params); size = 1; draw(); refresh(); });
  random.addEventListener('click', () => { params = randomParams(element.type, params); draw(); refresh(); });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => { viewer?.dispose(); viewer = null; dialog.remove(); });

  dialog.showModal();
  draw();
  refresh();
}
