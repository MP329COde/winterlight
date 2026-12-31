// Météo en un geste : préréglages en cartes, heure du jour, du redoux à la tempête, sens du vent.
import './weather-presets.css';
import { el } from './fields.js';
import { icon } from './icons.js';
import { t } from '../i18n.js';
import { HOURS, WEATHER_PRESETS, weatherMix } from './weather-mix.js';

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

  const choice = (label, options, value, commit) => {
    const input = el('select', { ariaLabel: t(label) }, ...options.map(([key, text]) => el('option', { value: String(key), textContent: t(text), selected: String(key) === String(value) })));
    input.addEventListener('change', () => commit(input.value));
    return el('label', { className: 'wp-choice' }, el('span', { textContent: t(label) }), input);
  };
  const hour = Math.max(0, HOURS.findIndex(([id]) => id === current.skyMood));
  const stormy = current.rainAmount > 0 ? -Math.min(1, current.rainAmount / .6) : Math.max(0, Math.min(1, (current.snowAmount - 1) / 1.6));
  const weatherLevels = [[-1, 'Redoux'], [-.5, 'Pluie légère'], [0, 'Calme'], [.35, 'Neige soutenue'], [.7, 'Tempête'], [1, 'Blizzard']];
  return el('div', { className: 'wp' }, cards,
    choice('Heure', HOURS.map(([id, label], index) => [index, label]), hour, index => apply({ skyMood: HOURS[Number(index)][0] })),
    choice('Météo', weatherLevels, weatherLevels.reduce((best, item) => Math.abs(item[0] - stormy) < Math.abs(best[0] - stormy) ? item : best, weatherLevels[2])[0],
      value => apply(weatherMix(Number(value), current.wind))),
    choice('Vent', [[-.5, 'Vent vers la gauche'], [0, 'Sans vent'], [.5, 'Vent vers la droite']], current.wind < -.2 ? -.5 : current.wind > .2 ? .5 : 0,
      value => apply({ wind: Number(value) })),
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
