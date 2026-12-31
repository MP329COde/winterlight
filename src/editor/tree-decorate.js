// Page « Décorer le sapin » : en plein écran, hors de la scène. Grand aperçu tournant à gauche, outils par
// famille à droite. Rien ne touche la scène avant « Appliquer ».
import { MAX_ORNAMENTS, cleanDesign } from '../tree-design.js';
import { treeSkeleton } from '../conifer.js';
import { el } from './fields.js';
import { History } from './state.js';
import { createPreview } from './tree-editor.js';
import { button, createDecorPanel, section } from './tree-decor-panel.js';
import { t } from '../i18n.js';
import './furniture-builder.css';
import './tree-editor.css';
import './tree-decorate.css';

const HEIGHT = 2.4;
const SAVED = 'winterlight.decorations';
const TABS = { themes: 'Thèmes', balls: 'Boules', garlands: 'Guirlandes', topper: 'Cime', mine: 'Mes décorations' };
const VIEWS = { whole: 'Vue d’ensemble', front: 'Face', close: 'De près', top: 'Dessus', foot: 'Pied' };

function readSaved() {
  try {
    const list = JSON.parse(localStorage.getItem(SAVED) || '[]');
    return Array.isArray(list) ? list.filter(item => typeof item?.name === 'string' && cleanDesign(item.design)) : [];
  } catch { return []; }
}

// { root, model, design, onApply(design), others } ; « others » : { count, apply(design) } pour les autres sapins.
export function openTreeDecorator({ root, model, design, onApply, others }) {
  // Point de départ : ce que la scène montre (« null » : l'habillage d'origine).
  let state = cleanDesign(design) ?? null, applied = JSON.stringify(state), tab = 'themes', timer = 0, leaving = false, spin = false, night = false;
  const history = new History();

  const close = button('Fermer', () => leave(), { className: 'ed-button secondary' });
  const apply = button('Appliquer au sapin', () => commit(), { className: 'ed-button primary' });
  const all = button('Appliquer à tous les sapins', () => { commit(); others?.apply(state); }, { className: 'ed-button secondary' });
  all.hidden = !others?.count;
  const undo = button('↶', () => travel('undo'), { title: 'Annuler (Ctrl+Z)', className: 'ed-button secondary' });
  const redo = button('↷', () => travel('redo'), { title: 'Rétablir (Ctrl+Y)', className: 'ed-button secondary' });
  const stage = el('div', { className: 'te-stage fb-stage' });
  const status = el('p', { className: 'fb-hint', role: 'status' });
  const spinButton = button('Tourner', () => { spin = !spin; spinButton.setAttribute('aria-pressed', String(spin)); preview.setSpin(spin); }, { pressed: false });
  const nightButton = button('Voir le soir', () => { night = !night; nightButton.setAttribute('aria-pressed', String(night)); preview.setNight(night); }, { pressed: false });
  const views = el('div', { className: 'fb-views', role: 'group', ariaLabel: t('Point de vue') },
    ...Object.entries(VIEWS).map(([name, label]) => { const node = button(label, () => preview.view(name)); node.dataset.view = name; return node; }),
    spinButton, nightButton);
  const tabs = el('div', { className: 'tx-tabs', role: 'tablist' }, ...Object.entries(TABS).map(([name, label]) => {
    const node = el('button', { type: 'button', role: 'tab', textContent: t(label), className: 'ed-mini' });
    node.dataset.tab = name;
    node.addEventListener('click', () => show(name));
    return node;
  }));
  const mine = el('div', { className: 'td' });
  const panel = createDecorPanel({
    getDesign: () => state,
    setDesign: (next, key) => set(next, key),
    getSkeleton: () => treeSkeleton(model, HEIGHT),
    onTool: () => marks(),
    group: () => (tab === 'mine' ? 'themes' : tab),
    note: 'Rien ne change dans la scène avant « Appliquer au sapin ».'
  });
  const body = el('div', { className: 'tx-body' }, panel.element, mine);
  const dialog = el('dialog', { className: 'ab-dialog fb-dialog ed-tree-decorator', ariaLabel: t('Décorer le sapin') },
    el('header', { className: 'ab-head' }, el('h2', { textContent: t('Décorer le sapin') }), undo, redo, all, apply, close),
    el('div', { className: 'fb-studio' },
      el('div', { className: 'fb-view' }, stage, views, status),
      el('div', { className: 'fb-side' }, tabs, body)));
  root.append(dialog);

  const preview = createPreview(stage, {
    onBuilt: () => marks(),
    onTap: hit => { panel.tap(hit); },
    paint: () => panel.tool.mode === 'paint' || panel.tool.mode === 'erase'
  });

  // « null » : l'habillage d'origine du sapin, sans décoration à retoucher.
  function set(next, key = null) {
    history.record(JSON.stringify(state), key);
    state = next;
    schedule(); chrome();
  }
  function travel(way) {
    const previous = history[way](JSON.stringify(state));
    if (previous === null) return;
    state = JSON.parse(previous);
    panel.render(); schedule(); chrome();
  }
  function marks() {
    preview.setMarks({ ornament: panel.tool.selected, points: panel.tool.garland >= 0 ? state?.garlands[panel.tool.garland]?.points ?? [] : [] }, model);
  }
  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      // « null » doit effacer aussi la décoration du modèle.
      preview.build({ ...model, decor: state ?? undefined }, true);
      marks();
    }, 40);
  }
  function chrome() {
    undo.disabled = !history.canUndo; redo.disabled = !history.canRedo;
    close.textContent = t('Fermer'); leaving = false;
    const count = state?.ornaments.length ?? 0;
    status.textContent = `${t('{n} suspensions sur le sapin', { n: count })} · ${t('{n} guirlandes', { n: state?.garlands.length ?? 0 })} · ${t('Glissez pour tourner, molette pour zoomer.')}${count >= MAX_ORNAMENTS ? ` ${t('Maximum atteint.')}` : ''}`;
  }

  // Décorations gardées sur cet ordinateur, à reposer sur n'importe quel sapin.
  function mineSection() {
    const list = readSaved();
    const name = el('input', { type: 'text', maxLength: 60, placeholder: t('Nom de la décoration'), ariaLabel: t('Nom de la décoration') });
    const write = next => {
      try { localStorage.setItem(SAVED, JSON.stringify(next)); } catch { status.textContent = t('Enregistrement impossible : la mémoire du navigateur est pleine.'); return; }
      mine.replaceChildren(mineSection());
    };
    const save = button('Enregistrer celle-ci', () => {
      const label = name.value.trim() || t('Décoration {n}', { n: list.length + 1 });
      write([...list.filter(item => item.name !== label), { name: label, design: state }].slice(-30));
    }, { className: 'ed-button primary', disabled: !state });
    return section('Mes décorations',
      el('div', { className: 'td-actions' }, name, save),
      list.length ? null : el('p', { className: 'te-help', textContent: t('Aucune décoration enregistrée pour l’instant.') }),
      ...list.map(item => el('div', { className: 'tx-saved' }, el('span', { textContent: item.name }),
        button('Poser', () => { panel.reset(); set(cleanDesign(item.design)); panel.render(); }),
        button('Supprimer', () => write(list.filter(other => other.name !== item.name))))));
  }
  function show(name) {
    tab = name;
    for (const node of tabs.children) node.setAttribute('aria-selected', String(node.dataset.tab === tab));
    panel.element.hidden = tab === 'mine'; mine.hidden = tab !== 'mine';
    if (tab === 'mine') mine.replaceChildren(mineSection());
    else {
      // Changer de famille rend la pose au clic : pas de pinceau resté armé.
      if (tab !== 'balls' && ['paint', 'erase', 'move'].includes(panel.tool.mode)) panel.tool.mode = 'select';
      if (tab !== 'garlands' && panel.tool.mode === 'draw') panel.tool.mode = 'place';
      panel.render();
    }
    body.scrollTop = 0;
  }

  const dirty = () => JSON.stringify(state) !== applied;
  function commit() { onApply(state); applied = JSON.stringify(state); leaving = true; dialog.close(); }
  function leave() {
    // Un travail non appliqué demande un second clic.
    if (history.canUndo && dirty() && !leaving) { leaving = true; close.textContent = t('Fermer sans appliquer ?'); return; }
    dialog.close();
  }
  dialog.addEventListener('cancel', event => { event.preventDefault(); leave(); });
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    const letter = event.key.toLowerCase();
    if (event.target.matches('input[type=text]')) return;
    if ((event.key === 'Delete' || event.key === 'Backspace') && !event.target.matches('input, select')) { event.preventDefault(); panel.remove(); return; }
    if (!(event.ctrlKey || event.metaKey) || (letter !== 'z' && letter !== 'y')) return;
    event.preventDefault();
    travel(letter === 'y' || event.shiftKey ? 'redo' : 'undo');
  });
  dialog.addEventListener('close', event => { if (event.target !== dialog) return; clearTimeout(timer); preview.dispose(); dialog.remove(); });

  dialog.showModal();
  chrome(); show('themes');
  preview.build({ ...model, decor: state ?? undefined }, true);
}
