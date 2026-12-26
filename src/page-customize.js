// Personnalisation de chaque page de l'interface : blocs masqués ou réordonnés, densité, couleur d'accent,
// page de démarrage. Tout est enregistré localement (localStorage) ; rien n'est envoyé nulle part.
// La logique pure (validation, fusion, déplacements) est dans page-layout.js.
import { icon } from './icons.js';
import './page-customize.css';
import { t, translateTree } from './i18n.js';
import {
  MAX_LAYOUT_BYTES, DENSITIES, loadLayout, saveLayout, serialiseLayout, normaliseLayout, resolvePage,
  setHidden, moveBlock, setDensity, setAccent, resetPage, setStartPage, inkFor
} from './page-layout.js';

const HIDDEN_CLASS = 'wl-block-hidden';
const SKIP_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'SCRIPT', 'STYLE', 'TEMPLATE', 'CANVAS', 'LEGEND']);
const SKIP_CLASSES = ['eyebrow', 'intro', 'lede', 'heading', 'hint', 'wl-customize', 'wl-scrim', 'reset-one', 'scene-toolbar'];
const CONTROLS = 'input,select,button,textarea,a,canvas';
const ACCENTS = [['#8dbcc5', 'Givre'], ['#7fd1a8', 'Menthe'], ['#e59ab4', 'Rose'], ['#a99be6', 'Lavande'], ['#f09a7a', 'Corail'], ['#d9b66e', 'Or']];
const DENSITY_LABELS = { compact: 'Compacte', normal: 'Normale', spacious: 'Aérée' };
const FOCUSABLE = 'button:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';
// Libellés lisibles pour les blocs dont le titre n'est pas parlant (nom de scène, aucun titre…).
const LABEL_HINTS = [
  ['.hero', () => t('Aperçu en direct')],
  ['.appearance-fields', () => t('Thème et langue')],
  ['.summary', () => t('Résumé de la scène')],
  ['.perf-advice', () => t('Conseil de performance')],
  ['.recommend-band', () => t('Suggestions pour vous')],
  ['.personal-fields', () => t('Réglages de la scène')]
];
const SLIDERS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';
const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim();
const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function initPageCustomize({ pages, storage = null }) {
  const pageIds = Object.keys(pages);
  const doc = document;
  let layout = loadLayout(storage, pageIds);
  let current = 'accueil';
  let open = false;
  let panel = null, scrim = null, trigger = null, status = null, opener = null;

  // ——— Découverte des blocs d'une section ———
  const isSimple = () => doc.documentElement.dataset.uiMode === 'simple';
  const sectionsOf = page => (pages[page] ?? []).map(id => doc.getElementById(id)).filter(Boolean);
  const isHeadingBox = el => !!el.querySelector(':scope > h1, :scope > h2') && !el.querySelector(CONTROLS);
  function candidates(section) {
    return [...section.children].filter(el => !SKIP_TAGS.has(el.tagName) && !SKIP_CLASSES.some(c => el.classList.contains(c)) && !isHeadingBox(el));
  }
  // Les identifiants sont fixés à la première observation, avant tout déplacement : ils restent stables.
  function register(section) {
    const list = candidates(section);
    const used = new Set(list.map(el => el.dataset.wlBlock).filter(Boolean));
    list.forEach((el, index) => {
      if (el.dataset.wlBlock) return;
      const cls = [...el.classList].find(c => /^[a-z][\w-]*$/.test(c) && c !== HIDDEN_CLASS);
      const base = (el.id || `${section.id}/${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`).replace(/[^\w:/.#@-]/g, '_').slice(0, 100);
      let id = base, n = 1;
      while (used.has(id)) id = `${base}#${++n}`;
      used.add(id);
      el.dataset.wlBlock = id;
      el.dataset.wlIdx = String(index);
    });
    return list.sort((a, b) => Number(a.dataset.wlIdx) - Number(b.dataset.wlIdx));
  }
  const defaultIds = page => sectionsOf(page).flatMap(section => register(section).map(el => el.dataset.wlBlock));
  const locked = el => !!el.querySelector('canvas');

  // ——— Application de la disposition au DOM (jamais de suppression : classe, ordre, attributs) ———
  function applyPage(page) {
    const sections = sectionsOf(page);
    const resolved = resolvePage(layout.pages[page], defaultIds(page));
    for (const section of sections) {
      const list = candidates(section);
      const rank = el => resolved.order.indexOf(el.dataset.wlBlock);
      const desired = list.slice().sort((a, b) => rank(a) - rank(b));
      if (desired.some((el, i) => el !== list[i])) {
        // Chaque bloc prend la place d'un autre bloc : les titres et textes d'introduction ne bougent pas.
        const marks = list.map(el => { const mark = doc.createComment(''); el.before(mark); return mark; });
        desired.forEach((el, i) => marks[i].before(el));
        // Le lien « Valeur d’origine » (src/features-ui.js) suit son réglage.
        for (const el of desired) if (el.resetButton) el.after(el.resetButton);
        marks.forEach(mark => mark.remove());
      }
      for (const el of list) el.classList.toggle(HIDDEN_CLASS, resolved.hidden.has(el.dataset.wlBlock) && !locked(el));
      if (resolved.density === 'normal') delete section.dataset.wlDensity; else section.dataset.wlDensity = resolved.density;
      if (resolved.accent) {
        section.dataset.wlAccent = '';
        section.style.setProperty('--wl-accent', resolved.accent);
        section.style.setProperty('--wl-ink', inkFor(resolved.accent));
      } else {
        delete section.dataset.wlAccent;
        section.style.removeProperty('--wl-accent');
        section.style.removeProperty('--wl-ink');
      }
    }
  }
  const applyAll = () => pageIds.forEach(applyPage);

  // ——— Libellé lisible d'un bloc, tiré de son titre ———
  function labelOf(el) {
    for (const [selector, label] of LABEL_HINTS) if (el.matches(selector)) return label();
    if (el.matches('button,a')) return clean(el.textContent).slice(0, 60);
    const aria = clean(el.getAttribute('aria-label'));
    if (aria) return aria;
    const head = el.querySelector('summary,h2,h3,h4,legend,.eyebrow,strong');
    if (head) {
      const own = head.tagName === 'SUMMARY' ? [...head.childNodes].find(n => n.nodeType === 3 && clean(n.nodeValue)) : null;
      const text = clean(own ? own.nodeValue : head.textContent);
      if (text) return text.slice(0, 60);
    }
    const field = el.matches('label') ? el : el.querySelector('label');
    if (field) {
      const text = clean([...field.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join(' '));
      if (text) return text.slice(0, 60);
    }
    const aside = clean(el.querySelector('[aria-label]')?.getAttribute('aria-label') || el.querySelector('button')?.textContent);
    return aside ? aside.slice(0, 60) : '';
  }
  function listed(section) {
    const simple = isSimple();
    return register(section).filter(el => !el.hidden && !(simple && el.closest('[data-advanced]'))
      && (el.classList.contains(HIDDEN_CLASS) || getComputedStyle(el).display !== 'none'));
  }

  // ——— Interface ———
  function createTrigger() {
    trigger = doc.createElement('button');
    trigger.type = 'button';
    trigger.className = 'wl-customize-button';
    trigger.setAttribute('aria-label', 'Personnaliser cette page');
    trigger.title = 'Personnaliser cette page';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.innerHTML = SLIDERS;
    trigger.addEventListener('click', openPanel);
    const bar = doc.querySelector('.topbar');
    const version = doc.getElementById('app-version');
    if (bar) bar.insertBefore(trigger, version && version.parentElement === bar ? version : null);
    translateTree(trigger);
  }

  function createPanel() {
    scrim = doc.createElement('div');
    scrim.className = 'wl-scrim';
    scrim.hidden = true;
    scrim.addEventListener('click', closePanel);
    panel = doc.createElement('div');
    panel.className = 'wl-customize';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'wl-customize-title');
    panel.hidden = true;
    panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closePanel(); return; }
      if (event.key !== 'Tab') return;
      const items = [...panel.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null || el === doc.activeElement);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (doc.activeElement === first || doc.activeElement === panel.querySelector('#wl-customize-title'))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && doc.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    panel.addEventListener('click', onClick);
    panel.addEventListener('change', onChange);
    doc.body.append(scrim, panel);
  }

  const swatch = (color, name, checked) => `<label class="wl-swatch" style="--wl-swatch:${color}"><input type="radio" name="wl-accent" value="${color}"${checked ? ' checked' : ''} aria-label="${escapeHtml(t(name))}" /><span aria-hidden="true"></span></label>`;

  function blockItem(el, index, count, canUp, canDown, resolvedHidden) {
    const id = el.dataset.wlBlock;
    const name = labelOf(el) || t('Bloc {n}', { n: index + 1 });
    const safe = escapeHtml(name), key = escapeHtml(id);
    const lock = locked(el);
    const advanced = el.matches('[data-advanced]') || !!el.closest('[data-advanced]');
    return `<li class="wl-block" data-block="${key}">
      <span class="wl-block-name">${safe}${advanced ? ' <small class="wl-tag">Avancé</small>' : ''}${lock ? ' <small class="wl-tag">Toujours affiché</small>' : ''}</span>
      <label class="wl-show"><input type="checkbox" role="switch" data-act="show" data-id="${key}" aria-label="${escapeHtml(t('Afficher : {name}', { name }))}"${resolvedHidden ? '' : ' checked'}${lock ? ' disabled' : ''} /></label>
      <button type="button" class="wl-move" data-act="up" data-id="${key}" aria-label="${escapeHtml(t('Monter : {name}', { name }))}"${canUp ? '' : ' disabled'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg></button>
      <button type="button" class="wl-move" data-act="down" data-id="${key}" aria-label="${escapeHtml(t('Descendre : {name}', { name }))}"${canDown ? '' : ' disabled'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
    </li>`;
  }

  function render(focus) {
    if (!panel) return;
    const pageLayout = layout.pages[current];
    const resolved = resolvePage(pageLayout, defaultIds(current));
    const groups = sectionsOf(current).map(section => ({ section, blocks: listed(section) }));
    const multi = groups.filter(g => g.blocks.length).length > 1;
    const title = clean(doc.getElementById('topbar-section')?.textContent) || current;
    const lists = groups.map(({ section, blocks }) => {
      const ordered = blocks.slice().sort((a, b) => resolved.order.indexOf(a.dataset.wlBlock) - resolved.order.indexOf(b.dataset.wlBlock));
      if (!ordered.length) return '';
      const heading = multi ? `<h4 class="wl-group">${escapeHtml(clean(section.querySelector('h2')?.textContent) || section.id)}</h4>` : '';
      return `${heading}<ul class="wl-blocks" aria-label="${escapeHtml(t('Blocs de la page'))}">${ordered.map((el, i) => blockItem(el, i, ordered.length, i > 0, i < ordered.length - 1, resolved.hidden.has(el.dataset.wlBlock))).join('')}</ul>`;
    }).join('');
    const accent = pageLayout?.accent ?? null;
    const isHome = current === 'accueil';
    panel.innerHTML = `
      <header class="wl-head">
        <div><p class="wl-eyebrow">PERSONNALISATION</p><h2 id="wl-customize-title" tabindex="-1">Personnaliser cette page</h2><p class="wl-page" data-i18n-skip>${escapeHtml(title)}</p></div>
        <button type="button" class="wl-close" data-act="close" aria-label="Fermer">${icon('close')}</button>
      </header>
      <div class="wl-body">
        <section class="wl-section" aria-labelledby="wl-h-blocks">
          <h3 id="wl-h-blocks">Blocs</h3>
          <p class="wl-hint">Masquez un bloc ou changez son ordre avec les flèches. Rien n’est supprimé : vous pouvez tout réafficher.</p>
          ${lists || '<p class="wl-hint">Cette page n’a pas de bloc à personnaliser.</p>'}
        </section>
        <fieldset class="wl-section wl-density"><legend>Densité</legend>
          <div class="wl-seg">${DENSITIES.map(d => `<label><input type="radio" name="wl-density" value="${d}"${(pageLayout?.density ?? 'normal') === d ? ' checked' : ''} /><span>${DENSITY_LABELS[d]}</span></label>`).join('')}</div>
        </fieldset>
        <fieldset class="wl-section wl-accents"><legend>Couleur d’accent de la page</legend>
          <div class="wl-swatches">
            <label class="wl-swatch wl-swatch-default"><input type="radio" name="wl-accent" value=""${accent ? '' : ' checked'} aria-label="Couleur par défaut" /><span aria-hidden="true">∅</span></label>
            ${ACCENTS.map(([color, name]) => swatch(color, name, accent === color)).join('')}
            <label class="wl-custom">Autre<input type="color" data-act="color" value="${accent ?? '#d9b66e'}" aria-label="Choisir une autre couleur" /></label>
          </div>
        </fieldset>
        <section class="wl-section" aria-labelledby="wl-h-start">
          <h3 id="wl-h-start">Démarrage</h3>
          <label class="wl-row"><span>Ouvrir cette page au lancement</span><input type="checkbox" role="switch" data-act="start"${(isHome ? !layout.startPage : layout.startPage === current) ? ' checked' : ''}${isHome ? ' disabled' : ''} aria-describedby="wl-start-hint" /></label>
          <p class="wl-hint" id="wl-start-hint">${isHome ? 'La vue d’ensemble est la page de démarrage par défaut.' : 'Winterlight s’ouvrira directement sur cette page.'}</p>
        </section>
        <section class="wl-section" aria-labelledby="wl-h-backup">
          <h3 id="wl-h-backup">Sauvegarde de la disposition</h3>
          <p class="wl-hint">Fichier local : rien n’est envoyé en ligne.</p>
          <div class="wl-actions">
            <button type="button" class="button secondary" data-act="export">Exporter</button>
            <button type="button" class="button secondary" data-act="import">Importer</button>
            <input type="file" accept="application/json,.json" data-act="file" hidden />
          </div>
        </section>
        <p class="wl-status" role="status" aria-live="polite"></p>
      </div>
      <footer class="wl-foot"><button type="button" class="button secondary" data-act="reset">Réinitialiser cette page</button><button type="button" class="button primary" data-act="close">Terminé</button></footer>`;
    translateTree(panel);
    status = panel.querySelector('.wl-status');
    if (focus) {
      const target = focus.map(selector => panel.querySelector(selector)).find(el => el && !el.disabled);
      (target ?? panel.querySelector('#wl-customize-title')).focus();
    }
  }

  function say(message) { if (status) status.textContent = t(message); }
  function commit(next, focus, message) {
    layout = next;
    if (!saveLayout(storage, layout, pageIds)) message = 'Enregistrement local impossible : la disposition ne sera pas conservée.';
    applyPage(current);
    render(focus);
    if (message) say(message);
  }

  function onClick(event) {
    const button = event.target.closest('button[data-act]');
    if (!button) return;
    const { act, id } = button.dataset;
    if (act === 'close') return closePanel();
    if (act === 'up' || act === 'down') {
      const section = sectionsOf(current).find(s => s.querySelector(`[data-wl-block="${CSS.escape(id)}"]`)?.parentElement === s);
      const group = section ? listed(section).map(el => el.dataset.wlBlock) : undefined;
      const at = k => `[data-act="${k}"][data-id="${CSS.escape(id)}"]`;
      return commit(moveBlock(layout, current, defaultIds(current), id, act === 'up' ? -1 : 1, group), [at(act), at(act === 'up' ? 'down' : 'up'), at('show')]);
    }
    if (act === 'reset') return commit(resetPage(layout, current), ['[data-act="reset"]'], 'Page réinitialisée.');
    if (act === 'export') {
      const url = URL.createObjectURL(new Blob([serialiseLayout(layout, pageIds)], { type: 'application/json' }));
      const link = doc.createElement('a');
      link.href = url; link.download = 'winterlight-disposition.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return say('Disposition exportée.');
    }
    if (act === 'import') panel.querySelector('[data-act="file"]').click();
  }

  async function importFile(input) {
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > MAX_LAYOUT_BYTES) throw new Error('size');
      const next = normaliseLayout(JSON.parse(await file.text()), pageIds);
      layout = next;
      const saved = saveLayout(storage, layout, pageIds);
      applyAll();
      render();
      say(saved ? 'Disposition importée.' : 'Enregistrement local impossible : la disposition ne sera pas conservée.');
    } catch (error) {
      say(error.message === 'size' ? 'Le fichier dépasse la limite de 64 Ko. La disposition actuelle est inchangée.' : 'Fichier JSON invalide. La disposition actuelle est inchangée.');
    } finally { input.value = ''; }
  }

  function onChange(event) {
    const input = event.target;
    const act = input.dataset?.act;
    if (act === 'file') return importFile(input);
    if (act === 'show') return commit(setHidden(layout, current, input.dataset.id, !input.checked), [`[data-act="show"][data-id="${CSS.escape(input.dataset.id)}"]`]);
    if (act === 'start') return commit(setStartPage(layout, input.checked ? current : null, pageIds), ['[data-act="start"]'], input.checked ? 'Cette page s’ouvrira au lancement.' : 'La vue d’ensemble s’ouvrira au lancement.');
    if (act === 'color') return commit(setAccent(layout, current, input.value), ['[data-act="color"]']);
    if (input.name === 'wl-density') return commit(setDensity(layout, current, input.value), ['input[name="wl-density"]:checked']);
    if (input.name === 'wl-accent') return commit(setAccent(layout, current, input.value || null), ['input[name="wl-accent"]:checked']);
  }

  function openPanel() {
    if (open) return;
    open = true;
    opener = doc.activeElement;
    render();
    panel.hidden = scrim.hidden = false;
    doc.getElementById('app')?.setAttribute('inert', '');
    trigger.setAttribute('aria-expanded', 'true');
    panel.querySelector('#wl-customize-title').focus();
  }
  function closePanel() {
    if (!open) return;
    open = false;
    panel.hidden = scrim.hidden = true;
    doc.getElementById('app')?.removeAttribute('inert');
    trigger.setAttribute('aria-expanded', 'false');
    (opener && opener.isConnected ? opener : trigger).focus();
  }

  createTrigger();
  createPanel();
  applyAll();
  // Le mode Simple/Avancé est appliqué un peu après le démarrage, ou changé par la personne : la liste suit.
  new MutationObserver(() => { if (open) render(); }).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-ui-mode'] });

  // Page de démarrage : appliquée seulement quand l'adresse ne désigne aucune page.
  if (layout.startPage && !location.hash) {
    history.replaceState(null, '', `#${layout.startPage}`);
    dispatchEvent(new HashChangeEvent('hashchange'));
  }

  return {
    /** À appeler quand la page affichée change (showPage). */
    onPage(page) {
      current = pages[page] ? page : 'accueil';
      applyPage(current);
      if (open) render();
    },
    open: openPanel,
    close: closePanel,
    layout: () => layout
  };
}
