// Liste des eaux de la scène et réglages de l'eau choisie (ou, sans choix, des prochaines versées).
import { waterLook } from '../ground-water.js';
import { WATER_FIELDS } from '../pond.js';
import { t } from '../i18n.js';
import { el } from './fields.js';
import { drainWater, fillOf, levelFor, updateWater, WATER_LOOKS, waterStroke } from './terrain-water.js';
import { groundControl } from './terrain-tools.js';

const button = (text, run, props = {}) => el('button', { type: 'button', className: 'ed-button secondary', textContent: text, ...props, onclick: run });
const area = body => Math.max(1, Math.round(body.cells.size / 16));
const name = (body, i) => `${t(body.ice ? 'Glace' : 'Eau')} ${i + 1}`;

export function waterList(bodies, selected, choose) {
  if (!bodies.length) return [];
  return [el('h3', { textContent: t('Eaux de la scène') }),
    el('ul', { className: 'tr-list' }, ...bodies.map((body, i) => el('li', { className: 'tr-row' },
      button(`${name(body, i)} · ${area(body)} m²`, () => choose(body === selected ? null : body), { className: 'ed-button secondary tr-grow', ariaPressed: String(body === selected) }))))];
}

export function waterSettings(ed, state, body, redraw) {
  const stroke = body && waterStroke(ed, body);
  const water = stroke ? { ice: !!stroke.ice, look: stroke.look ?? '', set: stroke.set ?? {} } : { ice: state.ice, look: state.look, set: state.set };
  const look = waterLook(water);
  // Sur une eau choisie, le changement est enregistré (annulable) ; sinon il vaut pour les prochaines.
  const change = patch => {
    if (body) updateWater(ed, body, patch); else Object.assign(state, patch);
    redraw();
  };
  const setting = (key, value) => change({ set: { ...water.set, [key]: value } });

  const range = (label, value, [min, max, step], preview, commit) => {
    const output = el('output', { textContent: String(value) }), input = el('input', { type: 'range', min, max, step, ariaLabel: label });
    input.value = value;
    input.addEventListener('input', () => { output.textContent = input.value; preview?.(Number(input.value)); });
    input.addEventListener('change', () => commit(Number(input.value)));
    return el('label', { className: 'tr-slider' }, el('span', { textContent: label }), input, output);
  };
  const field = (label, key) => range(label, Math.round(look[key] * 100) / 100, WATER_FIELDS[key].slice(1),
    value => body && groundControl(ed)?.tuneWater(body.index, { ...water.set, [key]: value }), value => setting(key, value));
  const pair = (label, options, current, pick) => el('div', { className: 'tr-actions', role: 'group', ariaLabel: label },
    ...options.map(([text, value]) => button(t(text), () => pick(value), { ariaPressed: String(current === value) })));

  const color = el('input', { type: 'color', value: look.color, ariaLabel: t('Couleur') });
  color.addEventListener('input', () => body && groundControl(ed)?.tuneWater(body.index, { ...water.set, color: color.value }));
  color.addEventListener('change', () => setting('color', color.value));
  const preset = el('select', { ariaLabel: t('Allure') }, ...WATER_LOOKS.map(([value, label]) => el('option', { value, textContent: t(label), selected: value === water.look })));
  // Une allure repart de ses propres réglages ; la couleur choisie à la main reste.
  preset.addEventListener('change', () => change({ look: preset.value, set: water.set.color ? { color: water.set.color } : {} }));

  return [
    el('h3', { textContent: body ? t('Réglages de cette eau') : t('Réglages des prochaines eaux') }),
    el('div', { className: 'tr-fill' },
      pair(t('Surface'), [['Eau', false], ['Glace', true]], water.ice, ice => change({ ice })),
      water.ice ? null : pair(t('Mouvement'), [['Animée', true], ['Immobile', false]], look.moving, moving => setting('moving', moving)),
      body
        ? range(t('Niveau (%)'), fillOf(ed, body), [20, 100, 5], null, value => change({ h: levelFor(ed, body, value) }))
        : range(t('Niveau (%)'), state.fill, [20, 100, 5], null, value => { state.fill = value; redraw(); }),
      water.ice ? null : el('label', { className: 'tr-pick' }, el('span', { textContent: t('Allure') }), preset),
      el('label', { className: 'tr-pick' }, el('span', { textContent: t('Couleur') }), color),
      field(t('Reflet'), 'reflection'),
      ...(water.ice || !look.moving ? [] : [field(t('Vitesse'), 'waveSpeed'), field(t('Rides'), 'ripple'), field(t('Taille des vagues'), 'waveSize'),
        field(t('Houle'), 'swell'), field(t('Vent (°)'), 'windAngle'), field(t('Scintillement'), 'glitter')]),
      ...(water.ice ? [] : [field(t('Limpidité'), 'clarity'), field(t('Glace de rive'), 'shoreIce')]),
      field(water.ice ? t('Neige sur la glace') : t('Neige qui flotte'), 'snow'),
      field(t('Rochers au bord'), 'rocks'),
      body ? button(t('Vider cette eau'), () => { if (!ed.frozen()) drainWater(ed, body); state.water = null; redraw(); }) : null)
  ];
}
