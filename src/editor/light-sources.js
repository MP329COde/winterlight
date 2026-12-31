// « Sources de la scène » : chaque lumière posée, à allumer, isoler, teinter ou priver d'ombre.
import './light-sources.css';
import { el } from './fields.js';
import { icon } from './icons.js';
import { t } from '../i18n.js';
import { ELEMENT_TYPES } from '../scene-data.js';
import { ambienceFromPhoto } from './photo-ambience.js';
import { objectLabel } from './panels.js';
import { listBaseObjects, targetOf } from '../scene-overlay.js';

const SWITCHES = ['lit', 'lights'];

// Réglage qui allume l'élément : son interrupteur, sinon sa visibilité.
export const switchOf = element => SWITCHES.find(key => ELEMENT_TYPES[element.type]?.params?.[key]?.type === 'bool') ?? null;
export const isOn = element => !element.hidden && (switchOf(element) ? element.params[switchOf(element)] !== false : true);

const lightsOf = holder => { const list = []; holder?.traverse(child => { if (child.isLight) list.push(child); }); return list; };

export function lightElements(ed) {
  return ed.doc.elements.filter(element => ['light', 'candle', 'stringlights', 'lantern'].includes(element.type)
    || lightsOf(ed.viewport?.overlay.holder(element.id)).length);
}

// Isoler : les autres sources s'éteignent dans l'aperçu seulement ; rien n'est écrit dans la scène.
function solo(ed, id) {
  ed.soloLight = ed.soloLight === id ? null : id;
  for (const element of ed.doc.elements) {
    const holder = ed.viewport.overlay.holder(element.id), muted = ed.soloLight && element.id !== ed.soloLight;
    holder?.traverse(child => { if (child.isLight) child.intensity = muted ? (child.userData.soloKept ??= child.intensity, 0) : (child.userData.soloKept ?? child.intensity); });
    if (!muted) holder?.traverse(child => { delete child.userData.soloKept; });
  }
}

// Lumières du décor de base (suspension, foyer, bougies…), regroupées par l'objet qui les porte.
function decorLights(ed) {
  const scene = ed.viewport?.engine.scene;
  if (!scene) return [];
  const objects = listBaseObjects(scene), named = new Set(objects), found = new Map();
  for (const object of objects) {
    let lit = false;
    object.traverseVisible(child => { if (child.isLight && child.intensity > 0) { let o = child; while (o !== object && !named.has(o)) o = o.parent; lit ||= o === object; } });
    if (!lit) continue;
    const name = objectLabel(object);
    if (!found.has(name)) found.set(name, object);
  }
  return [...found].map(([name, object]) => ({ name, target: targetOf(scene, object) }));
}

function decorRows(ed) {
  const lights = decorLights(ed);
  if (!lights.length) return null;
  return el('div', {}, el('h3', { textContent: t('Lumières du décor') }), el('ul', {}, ...lights.map(({ name, target }) => {
    const select = el('button', { type: 'button', className: 'ls-name', textContent: name });
    select.addEventListener('click', () => { ed.select({ kind: 'base', name: target }); ed.viewport.focus(); });
    return el('li', {}, el('div', { className: 'ls-line' }, icon('light', 14), select));
  })));
}

// Lumière sans luminaire : un clic l'ajoute, puis on la glisse où l'on veut.
function addRow(ed) {
  const add = (text, params, high) => {
    const button = el('button', { type: 'button', className: 'ed-button secondary', textContent: t(text) });
    button.addEventListener('click', () => {
      const at = high ? [ed.viewport.orbit.target.x, high, ed.viewport.orbit.target.z].map(v => Math.round(v * 100) / 100) : undefined;
      ed.addElement('light', { params, ...(at ? { at } : {}) });
    });
    return button;
  };
  return el('div', {}, el('h3', { textContent: t('Ajouter de la lumière') }),
    el('div', { className: 'ls-add' },
      add('Chaude', { color: '#ffc27b', intensity: 8 }),
      add('Froide', { color: '#a9c8ff', intensity: 8 }),
      add('Projecteur', { kind: 'spot', color: '#ffe2b8', intensity: 30, distance: 10 }),
      add('Partout (douce)', { color: '#ffe6c8', intensity: 22, distance: 0 }, 2)),
    el('p', { className: 'ed-hint', textContent: t('Aucun luminaire : seule la lumière est ajoutée.') }));
}

// La photo doit être cadrée comme la vue : les lumières sont posées sous les points clairs.
function photoRow(ed) {
  const input = el('input', { type: 'file', accept: 'image/*', hidden: true });
  const hint = el('p', { className: 'ed-hint', textContent: t('Cadrez la vue comme la photo : ses points clairs deviennent des lumières.') });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try { const count = await ambienceFromPhoto(ed, file); if (count !== null) hint.textContent = t('Ambiance appliquée, {count} lumières ajoutées.', { count }); }
    catch { hint.textContent = t('Image illisible.'); }
    input.value = '';
  });
  return el('div', {}, el('h3', { textContent: t('Ambiance d’après une photo') }),
    el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Choisir une photo…'), onclick: () => input.click() }), input, hint);
}

export function lightSources(ed, label) {
  const elements = lightElements(ed);
  const change = (element, edit) => ed.updateElement(element.id, edit, 'element');
  const rows = elements.map(element => {
    const on = isOn(element), name = label(element);
    const toggle = el('input', { type: 'checkbox', checked: on, ariaLabel: t('Allumer {name}', { name }) });
    toggle.addEventListener('change', () => {
      const key = switchOf(element);
      change(element, item => { if (key) { item.params[key] = toggle.checked; if (toggle.checked) delete item.hidden; } else if (toggle.checked) delete item.hidden; else item.hidden = true; });
    });
    const select = el('button', { type: 'button', className: 'ls-name', textContent: name });
    select.addEventListener('click', () => { ed.select({ kind: 'element', id: element.id }); ed.viewport.focus(); });
    const only = el('button', { type: 'button', className: 'ed-mini', textContent: t('Isoler'), ariaPressed: String(ed.soloLight === element.id) });
    only.addEventListener('click', () => { solo(ed, element.id); for (const node of only.closest('.ls').querySelectorAll('[aria-pressed]')) node.setAttribute('aria-pressed', 'false'); only.setAttribute('aria-pressed', String(ed.soloLight === element.id)); });
    const extras = [];
    if (element.type === 'light') {
      const color = el('input', { type: 'color', value: element.params.color, ariaLabel: t('Couleur') });
      color.addEventListener('change', () => change(element, item => { item.params.color = color.value; }));
      const power = el('input', { type: 'number', min: 0, max: 40, step: .5, value: element.params.intensity, ariaLabel: t('Intensité') });
      power.addEventListener('change', () => change(element, item => { item.params.intensity = Number(power.value); }));
      const shadow = el('input', { type: 'checkbox', checked: element.params.castShadow });
      shadow.addEventListener('change', () => change(element, item => { item.params.castShadow = shadow.checked; }));
      extras.push(el('div', { className: 'ls-extra' }, color, power, el('label', {}, shadow, el('span', { textContent: t('Ombre') }))));
    }
    return el('li', {}, el('div', { className: 'ls-line' }, toggle, icon('light', 14), select, only), ...extras);
  });
  return el('div', { className: 'ls' }, addRow(ed), photoRow(ed), el('h3', { textContent: t('Sources de la scène') }),
    rows.length ? el('ul', {}, ...rows) : el('p', { className: 'ed-hint', textContent: t('Aucune lumière ajoutée.') }),
    decorRows(ed));
}
