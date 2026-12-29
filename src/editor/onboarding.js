// « Premiers pas » : cinq gestes à essayer, cochés au fur et à mesure ; refermable et rejouable.
import './onboarding.css';
import './busy.css';
import { el } from './fields.js';
import { icon } from './icons.js';
import { t } from '../i18n.js';

export const STEPS = [
  ['create', 'Créer ou ouvrir une scène', 'Nom de la scène en haut, ou « ⋯ » pour une nouvelle.', '.ed-scene-name, #ed-scene-name'],
  ['add', 'Ajouter un élément', 'Rubrique Ajouter : cliquez une image, ou glissez-la dans la vue.', '.sh-grid, .ed-rail button'],
  ['move', 'Le déplacer', 'Cliquez-le puis glissez-le. L’anneau le tourne, la boule au-dessus l’agrandit.'],
  ['weather', 'Changer la météo ou la lumière', 'Rubriques Météo et Lumière de la bande de gauche.', '.ed-rail button:nth-of-type(3)'],
  ['save', 'Enregistrer', 'Ctrl+S. L’historique garde les versions précédentes.', '#ed-save, .ed-save']
];
const KEY = 'winterlight.editor.steps';

export function createProgress(storage) {
  const read = () => { try { return JSON.parse(storage.getItem(KEY)) ?? {}; } catch { return {}; } };
  const write = state => { try { storage.setItem(KEY, JSON.stringify(state)); } catch { /* stockage indisponible */ } };
  return {
    get state() { const { done = [], closed = false } = read(); return { done, closed }; },
    // Vrai si le geste vient d'être fait pour la première fois.
    note(id) { const { done, closed } = this.state; if (done.includes(id) || !STEPS.some(step => step[0] === id)) return false; write({ done: [...done, id], closed }); return true; },
    close() { write({ ...this.state, closed: true }); },
    restart() { write({ done: [], closed: false }); }
  };
}

export function mountOnboarding(ui, storage = localStorage) {
  const progress = createProgress(storage);
  const card = el('aside', { className: 'ed-steps', hidden: true, ariaLabel: t('Premiers pas') });
  ui.canvas.parentElement.append(card);
  let target = null;
  const point = step => {
    target?.classList.remove('ed-guide-target');
    target = step?.[3] ? document.querySelector(step[3]) : null;
    target?.classList.add('ed-guide-target');
  };
  function draw() {
    point(null);
    const { done } = progress.state;
    const close = el('button', { type: 'button', textContent: '×', title: t('Fermer'), ariaLabel: t('Fermer') });
    close.addEventListener('click', () => { progress.close(); card.hidden = true; point(null); });
    const next = STEPS.find(([id]) => !done.includes(id));
    card.replaceChildren(el('header', {}, el('strong', { textContent: `${t('Premiers pas')} ${done.length}/${STEPS.length}` }), close),
      el('ol', {}, ...STEPS.map(([id, title, help]) => el('li', { className: done.includes(id) ? 'done' : next?.[0] === id ? 'next' : '' },
        done.includes(id) ? icon('check', 13) : el('i'), el('span', { textContent: t(title) }), next?.[0] === id ? el('small', { textContent: t(help) }) : null,
        next?.[0] === id ? el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Montrez-moi'), onclick: () => point(next) }) : null))),
      ...(next ? [] : [el('p', { textContent: t('Bravo, vous connaissez l’essentiel. « ? » rouvre l’aide à tout moment.') })]));
  }
  draw();
  // Jamais sous automatisation (tests de bout en bout) : la carte couvrirait la vue.
  card.hidden = progress.state.closed || progress.state.done.length === STEPS.length || !!navigator.webdriver;
  return {
    note(id) { if (progress.note(id)) draw(); },
    restart() { progress.restart(); draw(); card.hidden = false; }
  };
}
