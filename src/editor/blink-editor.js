// Atelier du clignotement : on dessine son programme case par case (voies en lignes, temps en
// colonnes), avec un aperçu animé. openBlinkEditor(program) → Promise(programme validé ou null).
import { PROGRAM_LIMITS, PROGRAM_ORDER_LABELS, PROGRAM_PRESETS, cleanProgram, defaultProgram, programLevel } from '../blink-program.js';
import { el } from './fields.js';
import { t } from '../i18n.js';
import './blink-editor.css';

const LEVELS = [0, 1, .45];
const COLORS = ['#ffc27b', '#ff5a4a', '#57e07a', '#6ea2ff', '#ffd23a', '#ff6ad0', '#8ae8ff', '#ffffff'];
const PREVIEW_BULBS = 36;

export function openBlinkEditor(initial, { colors = COLORS } = {}) {
  let program = cleanProgram(initial) ?? defaultProgram(), speed = 1, brush = null, frame = 0;
  const bulbs = Array.from({ length: PREVIEW_BULBS }, (_, i) => {
    const bulb = el('i', { className: 'bk-bulb' });
    bulb.style.setProperty('--c', colors[i % colors.length]);
    return bulb;
  });
  const preview = el('div', { className: 'bk-preview', ariaHidden: 'true' }, ...bulbs);
  const grid = el('div', { className: 'bk-grid', role: 'grid', ariaLabel: t('Programme de clignotement') });
  const controls = el('div', { className: 'bk-controls' });

  const number = (label, key, step, title) => {
    const [min, max] = PROGRAM_LIMITS[key] ?? [1, 64];
    const input = el('input', { type: 'number', min, max, step, value: key === 'steps' ? program.steps.length : program[key], title: title ?? '' });
    input.dataset.bk = key;
    input.addEventListener('change', () => {
      const value = Math.max(min, Math.min(max, Number(input.value) || min));
      if (key === 'steps') program.steps = Array.from({ length: Math.round(value) }, (_, s) => program.steps[s] ?? Array(program.channels).fill(0));
      else program[key] = key === 'tempo' ? value : Math.round(value);
      program = cleanProgram(program); render();
    });
    return el('label', { className: 'bk-field' }, el('span', { textContent: t(label) }), input);
  };
  const tool = (label, run, title) => {
    const button = el('button', { type: 'button', className: 'ed-mini', textContent: t(label), title: title ? t(title) : '' });
    button.addEventListener('click', () => { run(); program = cleanProgram(program); render(); });
    return button;
  };

  function paint(cell, step, channel, value) {
    program.steps[step][channel] = value;
    cell.style.setProperty('--level', value);
    cell.setAttribute('aria-pressed', String(value > 0));
    cell.ariaLabel = t('Voie {c}, temps {s} : {v} %', { c: channel + 1, s: step + 1, v: Math.round(value * 100) });
  }

  function renderGrid() {
    grid.style.setProperty('--cols', program.steps.length);
    const cells = [];
    for (let c = 0; c < program.channels; c++) {
      const head = el('span', { className: 'bk-head', textContent: String(c + 1) });
      head.style.setProperty('--c', colors[c % colors.length]);
      cells.push(head);
      program.steps.forEach((step, s) => {
        const cell = el('button', { type: 'button', className: 'bk-cell' });
        cell.dataset.cell = `${s}:${c}`;
        cell.style.setProperty('--c', colors[c % colors.length]);
        paint(cell, s, c, step[c]);
        // Cliquer alterne éteint → plein → mi-éclat ; glisser peint la même valeur.
        cell.addEventListener('pointerdown', event => {
          event.preventDefault();
          const at = LEVELS.indexOf(program.steps[s][c]);
          brush = LEVELS[(at + 1) % LEVELS.length];
          paint(cell, s, c, brush);
        });
        cell.addEventListener('pointerenter', () => { if (brush !== null) paint(cell, s, c, brush); });
        cell.addEventListener('keydown', event => {
          if (event.key !== ' ' && event.key !== 'Enter') return;
          event.preventDefault();
          paint(cell, s, c, LEVELS[(LEVELS.indexOf(program.steps[s][c]) + 1) % LEVELS.length]);
        });
        cells.push(cell);
      });
    }
    grid.replaceChildren(...cells);
  }

  function render() {
    const order = el('select', {}, ...Object.entries(PROGRAM_ORDER_LABELS).map(([value, label]) => el('option', { value, textContent: t(label) })));
    order.value = program.order; order.dataset.bk = 'order';
    order.addEventListener('change', () => { program.order = order.value; render(); });
    const fade = el('input', { type: 'checkbox', checked: program.fade });
    fade.dataset.bk = 'fade';
    fade.addEventListener('change', () => { program.fade = fade.checked; });
    controls.replaceChildren(
      number('Voies', 'channels', 1), number('Temps', 'steps', 1), number('Temps par seconde', 'tempo', .1),
      el('label', { className: 'bk-field' }, el('span', { textContent: t('Répartition') }), order),
      program.order === 'block' ? number('Ampoules par groupe', 'block', 1) : '',
      el('label', { className: 'bk-check' }, fade, el('span', { textContent: t('Fondu enchaîné') })));
    renderGrid();
  }

  const presets = el('div', { className: 'bk-presets', role: 'group', ariaLabel: t('Points de départ') }, ...PROGRAM_PRESETS.map(preset => {
    const button = el('button', { type: 'button', className: 'ed-mini', textContent: t(preset.label) });
    button.dataset.preset = preset.id;
    button.addEventListener('click', () => { program = cleanProgram(structuredClone(preset.program)); render(); });
    return button;
  }));
  const tools = el('div', { className: 'bk-presets' },
    tool('Tout éteindre', () => { program.steps = program.steps.map(step => step.map(() => 0)); }),
    tool('Inverser', () => { program.steps = program.steps.map(step => step.map(v => Math.round((1 - v) * 100) / 100)); }),
    tool('Décaler', () => { program.steps = [program.steps.at(-1), ...program.steps.slice(0, -1)]; }),
    tool('Miroir des temps', () => { program.steps = [...program.steps, ...program.steps.slice(1, -1).reverse()]; }, 'Ajoute le retour après l’aller'),
    tool('Au hasard', () => { program.steps = program.steps.map(step => step.map(() => (Math.random() < .4 ? 1 : 0))); }));

  const cancel = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Annuler') });
  const apply = el('button', { type: 'button', className: 'ed-button primary', textContent: t('Utiliser ce programme') });
  apply.dataset.bk = 'apply';
  const dialog = el('dialog', { className: 'ed-dialog bk-dialog' },
    el('h2', { textContent: t('Mon programme de clignotement') }),
    el('p', { className: 'bk-help', textContent: t('Chaque ligne est une voie d’ampoules, chaque colonne un temps. Cliquez ou glissez pour allumer.') }),
    preview, presets, controls, el('div', { className: 'bk-scroll' }, grid), tools, el('div', { className: 'ed-dialog-actions' }, cancel, apply));

  const start = performance.now();
  function tick() {
    const time = (performance.now() - start) / 1000;
    bulbs.forEach((bulb, i) => bulb.style.setProperty('--level', Math.min(1, programLevel(program, time, i, speed) / 1.4)));
    const current = Math.floor(time * program.tempo) % program.steps.length;
    for (const cell of grid.querySelectorAll('.bk-cell')) cell.classList.toggle('now', Number(cell.dataset.cell.split(':')[0]) === current);
    frame = requestAnimationFrame(tick);
  }
  const release = () => { brush = null; };
  window.addEventListener('pointerup', release);

  return new Promise(resolve => {
    let result = null;
    cancel.addEventListener('click', () => dialog.close());
    apply.addEventListener('click', () => { result = cleanProgram(program); dialog.close(); });
    dialog.addEventListener('close', () => {
      cancelAnimationFrame(frame); window.removeEventListener('pointerup', release); dialog.remove(); resolve(result);
    }, { once: true });
    document.body.append(dialog);
    render();
    dialog.showModal();
    tick();
  });
}
