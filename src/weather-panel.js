// Page « Météo » : neige, nuages, programme en boucle et enregistrement vidéo.
import './weather-panel.css';
import { number, t } from './i18n.js';
import { sceneData } from './scene-registry.js';
import { overlayKey } from './scene-data.js';
import { decorModels } from './decor-models.js';
import { PROGRAM_MAX_STEPS, WEATHER_DEFAULTS, programDuration } from './weather.js';
import { recordCanvas, recorderType } from './record.js';

const percent = value => `${number(Math.round(value * 100))} %`;
const signed = (negative, positive) => value => Math.abs(value) < .01 ? t('Uniforme') : `${t(value < 0 ? negative : positive)} ${percent(Math.abs(value))}`;

// [clé, libellé, min, max, pas, format]
const SNOW = [
  ['snowAmount', 'Quantité de flocons', 0, 3, .1, percent],
  ['snowfallEdges', 'Où les flocons tombent', -1, 1, .1, signed('Centre', 'Côtés')],
  ['snowPermanent', 'Couche permanente au sol', 0, 1.5, .05, value => value ? percent(value) : t('Aucune')],
  ['snowEdges', 'Où la neige s’entasse au sol (forêt et nuit)', -1, 1, .1, signed('Centre', 'Côtés')],
  ['snowSway', 'Balancement des flocons', 0, 3, .1, percent]
];
const SNOW_TINTS = [['white', 'Blanc'], ['blue', 'Bleuté'], ['gold', 'Doré'], ['pink', 'Rosé']];
const RAIN = [
  ['rainAmount', 'Pluie', 0, 2, .05, value => value ? percent(value) : t('Aucune')],
  ['lightning', 'Éclairs (extérieurs)', 0, 1, .05, value => value ? percent(value) : t('Aucun')],
  ['wetAmount', 'Surfaces mouillées (extérieurs)', 0, 1, .05, value => value ? percent(value) : t('Désactivé')],
  ['wetSpots', 'Gouttes et auréoles', 0, 1, .05, value => value ? percent(value) : t('Aucune')]
];
const CLOUDS = [
  ['cloudCover', 'Couverture du ciel', 0, 2, .05, percent],
  ['cloudDrift', 'Déplacement (négatif : vers la gauche)', -6, 6, .5, value => `× ${number(value)}`],
  ['cloudLoop', 'Boucle des nuages', 0, 600, 10, value => value ? `${number(value)} s` : t('Sans fin')],
  ['cloudBand', 'Couloir de passage', 0, 1, .05, value => value ? percent(value) : t('Tout le ciel')],
  ['cloudPath1', 'Hauteur à gauche', 0, 1, .05, percent],
  ['cloudPath2', 'Hauteur au centre gauche', 0, 1, .05, percent],
  ['cloudPath3', 'Hauteur au centre droit', 0, 1, .05, percent],
  ['cloudPath4', 'Hauteur à droite', 0, 1, .05, percent]
];
const STEP_FIELDS = [
  ['seconds', 'Durée (s)', 1, 3600, 1, 30], ['snowAmount', 'Neige (×)', 0, 3, .1, 1], ['wind', 'Vent', -1, 1, .1, 0],
  ['cloudCover', 'Nuages (×)', 0, 2, .1, 1], ['cloudDrift', 'Vitesse des nuages', -6, 6, .5, 1],
  ['rainAmount', 'Pluie (×)', 0, 2, .1, 0], ['lightning', 'Éclairs', 0, 1, .1, 0]
];
// Exemple prêt à l'emploi : calme, chute épaisse, tempête, accalmie.
export const SAMPLE_PROGRAM = [
  { seconds: 40, snowAmount: .4, wind: 0, cloudCover: .7, cloudDrift: 1 },
  { seconds: 30, snowAmount: 1.6, wind: .2, cloudCover: 1.3, cloudDrift: 2 },
  { seconds: 25, snowAmount: 2.8, wind: .8, cloudCover: 1.9, cloudDrift: 4 },
  { seconds: 30, snowAmount: .8, wind: .1, cloudCover: 1, cloudDrift: 1 }
];
// La neige tourne à la pluie, l'orage éclate, puis le froid revient.
export const STORM_PROGRAM = [
  { seconds: 30, snowAmount: 1, rainAmount: 0, lightning: 0, wind: .1, cloudCover: 1, cloudDrift: 1 },
  { seconds: 30, snowAmount: 0, rainAmount: .8, lightning: .2, wind: .3, cloudCover: 1.6, cloudDrift: 2 },
  { seconds: 40, snowAmount: 0, rainAmount: 1.8, lightning: .9, wind: .7, cloudCover: 2, cloudDrift: 4 },
  { seconds: 30, snowAmount: .6, rainAmount: .2, lightning: 0, wind: .2, cloudCover: 1.2, cloudDrift: 1.5 }
];

const element = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };

export function initWeatherPanel({ section, getSettings, patch, canvas, getEngine }) {
  const locked = () => sceneData(overlayKey(getSettings()))?.settings ?? {};
  const controls = [];
  const slider = ([key, label, min, max, step, format]) => {
    const output = element('output'), input = element('input', { type: 'range', min, max, step, id: `weather-${key}` });
    const note = element('span', { className: 'weather-locked', textContent: 'Imposé par la scène', hidden: true });
    input.addEventListener('input', () => patch({ [key]: Number(input.value) }));
    controls.push({ key, input, output, note, format });
    return element('label', { className: 'field' }, `${label} `, output, input, note);
  };
  const check = (key, label) => {
    const input = element('input', { type: 'checkbox', role: 'switch', id: `weather-${key}` });
    input.addEventListener('change', () => patch({ [key]: input.checked }));
    controls.push({ key, input, toggle: true });
    return element('label', { className: 'setting-row' }, element('strong', { textContent: label }), input);
  };

  const steps = element('ol', { className: 'weather-steps' }), total = element('p', { className: 'hint' });
  const program = () => getSettings().weatherProgram ?? [];
  const button = (label, handler, className = 'button secondary') => {
    const node = element('button', { type: 'button', className, textContent: label });
    node.addEventListener('click', handler);
    return node;
  };
  // La pluie et les éclairs partent du réglage courant : ajouter une étape ne les coupe pas.
  const addStep = button('Ajouter une étape', () => patch({ weatherProgram: [...program(), Object.fromEntries(STEP_FIELDS.map(([name, , , , , fallback]) => [name, name === 'rainAmount' || name === 'lightning' ? getSettings()[name] : fallback]))] }));
  const storm = button('Exemple : un orage', () => patch({ weatherProgram: STORM_PROGRAM.map(step => ({ ...step })) }));
  const tint = element('select', { id: 'weather-snowColor' }, ...SNOW_TINTS.map(([value, textContent]) => element('option', { value, textContent })));
  tint.addEventListener('change', () => patch({ snowColor: tint.value }));
  controls.push({ key: 'snowColor', input: tint, choice: true });
  const cloudModel = element('select', { id: 'weather-cloudModel' },
    ...Object.entries(decorModels.cloudModel.choices).map(([value, textContent]) => element('option', { value, textContent })));
  cloudModel.addEventListener('change', () => patch({ cloudModel: cloudModel.value }));
  controls.push({ key: 'cloudModel', input: cloudModel, choice: true });
  const sample = button('Exemple : une tempête passe', () => patch({ weatherProgram: SAMPLE_PROGRAM.map(step => ({ ...step })) }));
  const clear = button('Effacer le programme', () => patch({ weatherProgram: [] }));
  let drawn = '';
  function drawSteps() {
    const list = program(), key = JSON.stringify(list);
    if (key === drawn) return;
    drawn = key;
    steps.replaceChildren(...list.map((step, i) => {
      const fields = STEP_FIELDS.map(([name, label, min, max, stepSize, fallback]) => {
        const input = element('input', { type: 'number', min, max, step: stepSize, value: step[name] ?? fallback });
        input.addEventListener('change', () => patch({ weatherProgram: program().map((item, j) => j === i ? { ...item, [name]: Number(input.value) } : item) }));
        return element('label', {}, element('span', { textContent: label }), input);
      });
      return element('li', {}, ...fields, button('Retirer', () => patch({ weatherProgram: program().filter((_, j) => j !== i) })));
    }));
    total.textContent = list.length ? t('Durée du programme : {seconds} s', { seconds: number(programDuration(list)) }) : t('Aucune étape : la météo reste celle des réglages ci-dessus.');
    addStep.disabled = list.length >= PROGRAM_MAX_STEPS;
    clear.disabled = !list.length;
  }

  // Enregistrement vidéo de l'aperçu.
  const length = element('select', { id: 'weather-record-length' },
    ...[10, 30, 60, 120].map(seconds => element('option', { value: seconds, textContent: `${seconds} s` })),
    element('option', { value: 'program', textContent: 'Durée du programme' }));
  const status = element('p', { className: 'hint', role: 'status' });
  let abort = null;
  const record = button('Enregistrer la vidéo', async () => {
    if (abort) { abort.abort(); return; }
    if (!getEngine()) { status.textContent = t('Passez en 3D pour enregistrer une vidéo.'); return; }
    const seconds = length.value === 'program' ? programDuration(program()) : Number(length.value);
    if (!seconds) { status.textContent = t('Ajoutez d’abord des étapes au programme.'); return; }
    abort = new AbortController();
    record.textContent = t('Arrêter l’enregistrement');
    try {
      const { blob, extension } = await recordCanvas(canvas(), seconds, { signal: abort.signal, onProgress: value => { status.textContent = `${percent(value)} · ${t('gardez l’aperçu visible')}`; } });
      const link = element('a', { href: URL.createObjectURL(blob), download: `winterlight-${getSettings().scene}.${extension}` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      status.textContent = t('Vidéo enregistrée : {size} Mo.', { size: number(blob.size / 1048576, { maximumFractionDigits: 1 }) });
    } catch (error) { console.warn(error); status.textContent = t('L’enregistrement a échoué sur cet appareil.'); }
    abort = null;
    record.textContent = t('Enregistrer la vidéo');
  }, 'button primary');

  const reset = button('Revenir à la météo d’origine', () => patch({ ...WEATHER_DEFAULTS, weatherProgram: [] }));
  section.replaceChildren(
    element('p', { className: 'eyebrow', textContent: 'LE CIEL DE VOTRE SCÈNE' }), element('h2', { textContent: 'Météo' }),
    element('p', { className: 'intro', textContent: 'Réglez la neige et les nuages, programmez leur évolution et filmez le résultat.' }),
    element('h3', { textContent: 'Neige' }), ...SNOW.map(slider), element('label', { className: 'field' }, 'Couleur des flocons', tint),
    element('h3', { textContent: 'Pluie et orage' }), ...RAIN.map(slider),
    element('h3', { textContent: 'Nuages' }), element('label', { className: 'field' }, 'Modèle de nuages', cloudModel),
    check('cloudsEverywhere', 'Nuages aussi en forêt et sur les fonds extérieurs'), ...CLOUDS.map(slider),
    element('h3', { textContent: 'Programme' }), check('weatherLoop', 'Rejouer en boucle'), total, steps,
    element('div', { className: 'weather-actions' }, addStep, sample, storm, clear),
    element('h3', { textContent: 'Vidéo' }),
    ...(recorderType() ? [element('label', { className: 'field' }, 'Durée', length), element('div', { className: 'weather-actions' }, record), status]
      : [element('p', { className: 'hint', textContent: 'Ce navigateur ne permet pas d’enregistrer une vidéo.' })]),
    reset);

  return {
    refresh() {
      const settings = getSettings(), imposed = locked();
      for (const { key, input, output, note, format, toggle, choice } of controls) {
        const fixed = key in imposed, value = fixed ? imposed[key] : settings[key];
        if (toggle) input.checked = value; else if (choice) input.value = value; else { input.value = value; output.textContent = format(Number(value)); note.hidden = !fixed; }
        input.disabled = fixed;
      }
      drawSteps();
    }
  };
}
