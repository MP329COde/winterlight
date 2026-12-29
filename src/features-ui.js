// Confort de l'interface : aperçu épinglé, annuler / rétablir, retour à la valeur d'origine, recherche
// dans les réglages et clic sur un objet de l'aperçu. src/app.js garde la main sur les réglages.
import './features.css';
import { defaults, looks } from './settings.js';
import { createHistory } from './settings-history.js';
import { searchSettings } from './settings-search.js';
import { pickTargets } from './pick-target.js';
import { namesAt } from './scene-view.js';
import { t } from './i18n.js';
import { featureReleased } from './release-gate.js';

export const PINNED_PAGES = ['personnalisation', 'decor', 'eclairage', 'meteo', 'rendu'];
// Jamais annulés ni réinitialisés : la photo retirée est effacée de l'appareil.
const EXCLUDED = new Set(['framePhoto', 'pinPreview']);

export function initFeaturesUi({ getSettings, patch, getEngine, currentPage }) {
  const $ = id => document.getElementById(id);
  const sections = PINNED_PAGES.filter(id => featureReleased(id)).map($);

  // ——— Réglages couverts : les contrôles des pages Personnalisation et Rendu ———
  const controls = sections.flatMap(section => [...section.querySelectorAll('input[id], select[id]')])
    .filter(control => control.id in defaults && !EXCLUDED.has(control.id));
  const history = createHistory({ keys: [...new Set([...controls.map(control => control.id), 'decorOverrides', 'lightRig', 'hearthModel', 'treeModel',
    ...Object.keys(looks.natural)])] });

  // ——— Annuler / rétablir ———
  const toolbars = sections.map(section => {
    const bar = document.createElement('div');
    bar.className = 'scene-toolbar';
    bar.innerHTML = `<button type="button" class="button secondary" data-history="undo">Annuler</button>
      <button type="button" class="button secondary" data-history="redo">Rétablir</button>
      <label class="setting-row"><span><strong>Aperçu épinglé</strong></span><input type="checkbox" role="switch" data-pin /></label>`;
    section.querySelector('h2').after(bar);
    return bar;
  });
  let replaying = false;
  function step(direction) {
    const values = history[direction]();
    if (!values) return;
    replaying = true;
    try { patch(values); } finally { replaying = false; }
  }
  for (const bar of toolbars) {
    bar.addEventListener('click', event => { const button = event.target.closest('[data-history]'); if (button) step(button.dataset.history); });
    bar.querySelector('[data-pin]').addEventListener('change', event => patch({ pinPreview: event.target.checked }));
  }
  document.addEventListener('keydown', event => {
    if (!PINNED_PAGES.includes(currentPage()) || !(event.metaKey || event.ctrlKey) || event.altKey) return;
    if (event.target.matches?.('input:not([type=range]):not([type=checkbox]), textarea')) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    step(key === 'y' || event.shiftKey ? 'redo' : 'undo');
  });

  // ——— Retour à la valeur d'origine, réglage par réglage ———
  const resets = controls.map(control => {
    const holder = control.closest('label, .field');
    if (!holder) return null;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'reset-one'; button.hidden = true;
    button.textContent = 'Valeur d’origine';
    holder.after(button);
    holder.resetButton = button;
    button.addEventListener('click', () => patch(control.id === 'look'
      ? { look: defaults.look, ...looks.natural } : { [control.id]: defaults[control.id] }));
    return { control, holder, button };
  }).filter(Boolean);

  // ——— Recherche ———
  const search = document.createElement('div');
  search.className = 'settings-search';
  search.innerHTML = `<input type="search" id="settings-search" autocomplete="off" placeholder="Rechercher un réglage" aria-label="Rechercher un réglage" /><ul hidden></ul>`;
  document.querySelector('.sidebar nav').before(search);
  const input = search.querySelector('input'), list = search.querySelector('ul');

  const firstText = element => (element.querySelector('.fine-tune-name, strong')?.textContent ??
    [...element.childNodes].find(node => node.nodeType === 3 && node.textContent.trim())?.textContent ?? element.textContent).trim();
  // Indisponible : masqué à l'intérieur de sa page (autre scène, application de bureau…).
  function unavailable(element, section) {
    for (let node = element; node && node !== section; node = node.parentElement) if (node.hidden) return true;
    return false;
  }
  function index() {
    const rank = section => PINNED_PAGES.includes(section.id) ? 0 : section.id === 'bibliotheque' ? 2 : 1;
    const seen = new Set();
    return [...document.querySelectorAll('main section[id]')].sort((a, b) => rank(a) - rank(b)).flatMap(section => {
      const page = section.querySelector('h2')?.textContent ?? '';
      return [...section.querySelectorAll('h2, h3, summary, .field, .setting-row')]
        .filter(element => !element.closest('.scene-toolbar, [data-recommend]'))
        .map(element => {
          return { title: firstText(element), extra: element.textContent, page, element, unavailable: unavailable(element, section) };
        });
    }).filter(entry => { const key = `${entry.title}|${entry.page}`; return !seen.has(key) && seen.add(key); });
  }
  function reveal(element) {
    const section = element.closest('main section[id]');
    if (getSettings().uiMode === 'simple' && element.closest('[data-advanced]')) patch({ uiMode: 'advanced' });
    if (location.hash !== `#${section.id}`) location.hash = section.id;
    for (let node = element.parentElement; node && node !== section; node = node.parentElement) if (node.tagName === 'DETAILS') node.open = true;
    // La page est affichée par « hashchange », après ce tour de boucle.
    setTimeout(() => {
      element.scrollIntoView({ block: 'center', behavior: 'smooth' });
      element.classList.add('settings-flash');
      setTimeout(() => element.classList.remove('settings-flash'), 2400);
      (element.matches('summary') ? element : element.querySelector('input, select, button'))?.focus({ preventScroll: true });
    }, 60);
  }
  let results = [];
  function renderResults() {
    results = searchSettings(index(), input.value);
    list.replaceChildren(...results.map((entry, position) => {
      const item = document.createElement('li'), button = document.createElement('button'), where = document.createElement('small');
      button.type = 'button'; button.dataset.result = String(position);
      button.textContent = entry.title;
      where.textContent = entry.unavailable ? `${entry.page} · ${t('indisponible pour cette scène')}` : entry.page;
      button.append(where); item.append(button);
      return item;
    }));
    if (!results.length && input.value.trim().length > 1) {
      const item = document.createElement('li'); item.textContent = t('Aucun réglage trouvé.'); list.append(item);
    }
    list.hidden = !list.childElementCount;
  }
  const close = () => { list.hidden = true; };
  function choose(position) {
    const entry = results[position];
    if (!entry) return;
    close(); input.value = '';
    // Réglage masqué pour cette scène : sa page s'ouvre, sans rien à surligner.
    if (entry.unavailable) location.hash = entry.element.closest('main section[id]').id;
    else reveal(entry.element);
  }
  input.addEventListener('input', renderResults);
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') { input.value = ''; close(); }
    else if (event.key === 'Enter') choose(0);
    else if (event.key === 'ArrowDown') { event.preventDefault(); list.querySelector('button')?.focus(); }
  });
  list.addEventListener('click', event => { const button = event.target.closest('[data-result]'); if (button) choose(Number(button.dataset.result)); });
  document.addEventListener('click', event => { if (!search.contains(event.target)) close(); });

  // ——— Clic sur un objet de l'aperçu ———
  const preview = $('preview');
  preview.dataset.pickable = '';
  let down = null;
  preview.addEventListener('pointerdown', event => { down = { x: event.clientX, y: event.clientY }; });
  preview.addEventListener('click', event => {
    if (document.fullscreenElement || preview.classList.contains('tv-mode') || currentPage() === 'creer' || event.target.closest('button, a, input, select, .load-card')) return;
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 6) return;
    const canvas = $('scene'), box = canvas.getBoundingClientRect();
    const hit = pickTargets(namesAt(getEngine(), (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height));
    const control = hit && $(hit.control);
    const holder = control?.closest('label, .field, .setting-row');
    if (holder && !unavailable(holder, holder.closest('main section[id]'))) reveal(holder);
  });

  return {
    /** À chaque enregistrement des réglages, avec l'état précédent. */
    record(previous, next) { if (!replaying && PINNED_PAGES.includes(currentPage())) history.record(previous, next); },
    sync(settings) {
      for (const bar of toolbars) {
        bar.querySelector('[data-history="undo"]').disabled = !history.canUndo;
        bar.querySelector('[data-history="redo"]').disabled = !history.canRedo;
        bar.querySelector('[data-pin]').checked = settings.pinPreview;
      }
      for (const { control, holder, button } of resets) {
        button.hidden = holder.hidden || control.disabled || settings[control.id] === defaults[control.id];
        const name = firstText(holder);
        button.setAttribute('aria-label', `${t('Valeur d’origine')} : ${name}`);
      }
    }
  };
}
