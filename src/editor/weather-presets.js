// Météo en un geste : préréglages en cartes, heure du jour, du redoux à la tempête, sens du vent.
import './weather-presets.css';
import { el } from './fields.js';
import { icon } from './icons.js';
import { t } from '../i18n.js';
import { HOURS, round, WEATHER_PRESETS, weatherMix } from './weather-mix.js';

export function weatherSection(ed) {
  const settings = () => ({ ...ed.baseSettings, ...ed.doc.settings });
  const apply = values => ed.mutate(doc => { Object.assign(doc.settings, values); }, 'settings');
  const current = settings();

  const cards = el('div', { className: 'wp-cards' }, ...Object.values(WEATHER_PRESETS).map(preset => {
    const node = el('button', { type: 'button', className: 'wp-card', ariaPressed: String(Object.entries(preset.values).every(([key, value]) => current[key] === value)) },
      icon(preset.icon, 18), el('span', { textContent: t(preset.label) }));
    node.style.background = `linear-gradient(160deg, ${preset.colors[0]}, ${preset.colors[1]})`;
    node.addEventListener('click', () => apply(preset.values));
    return node;
  }));

  const range = (label, attributes, text, commit) => {
    const input = el('input', { type: 'range', ...attributes, ariaLabel: t(label) }), output = el('small', { textContent: text(Number(input.value)) });
    input.addEventListener('input', () => { output.textContent = text(Number(input.value)); });
    input.addEventListener('change', () => commit(Number(input.value)));
    return el('label', { className: 'wp-range' }, el('span', { textContent: t(label) }), output, input);
  };
  const hour = Math.max(0, HOURS.findIndex(([id]) => id === current.skyMood));
  const stormy = current.rainAmount > 0 ? -Math.min(1, current.rainAmount / .6) : Math.max(0, Math.min(1, (current.snowAmount - 1) / 1.6));
  const side = el('div', { className: 'wp-wind', role: 'group', ariaLabel: t('Vent') }, ...[[-.5, '← Vent'], [0, 'Sans vent'], [.5, 'Vent →']].map(([value, label]) => {
    const node = el('button', { type: 'button', className: 'ed-mini', textContent: t(label), ariaPressed: String(Math.sign(current.wind) === Math.sign(value)) });
    node.addEventListener('click', () => apply({ wind: value }));
    return node;
  }));
  return el('div', { className: 'wp' }, cards,
    range('Heure', { min: 0, max: HOURS.length - 1, step: 1, value: hour }, i => t(HOURS[i][1]), i => apply({ skyMood: HOURS[i][0] })),
    range('Redoux ↔ tempête', { min: -1, max: 1, step: .1, value: round(stormy) }, v => t(v < -.3 ? 'Redoux' : v > .6 ? 'Tempête' : v > .2 ? 'Neige soutenue' : 'Calme'),
      v => apply(weatherMix(v, current.wind))),
    side,
    groundRow(ed, current, apply));
}

// Sol : traces de pas du décor (paysage de forêt) et relief sculpté au pinceau.
function groundRow(ed, current, apply) {
  const prints = el('input', { type: 'checkbox', checked: current.footprints !== false });
  prints.addEventListener('change', () => apply({ footprints: prints.checked }));
  return el('div', { className: 'wp-ground' }, el('h3', { textContent: t('Sol') }),
    ed.doc.base === 'forest' ? el('label', { className: 'wp-check' }, prints, el('span', { textContent: t('Traces de pas du décor') })) : null,
    el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Sculpter le sol…'), onclick: () => ed.sculpt() }));
}
