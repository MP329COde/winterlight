// Boîte « Préférences » de l'éditeur : apparence, panneaux, vue 3D et aimantation.
import { el, field } from './fields.js';
import { forgetPictures } from './thumbs.js';
import './studio-prefs.css';
import { t } from '../i18n.js';
import { ACCENTS, AI_DOCKS, DEFAULT_PREFS, DENSITIES, LAYOUTS, MENU_SIZES, THEMES, TOOLBAR_LABELS, VIEWBAR_PLACES } from './prefs.js';
import { POINTERS } from './pointer.js';

export const labelled = table => Object.fromEntries(Object.entries(table).map(([value, label]) => [value, t(label)]));
const numbers = (values, label) => ({ type: 'enum', values: Object.fromEntries(values.map(v => [v, label(v)])) });
const bool = { type: 'bool' };
const slider = (min, max, step, unit) => ({ type: 'number', min, max, step, unit });

const sections = () => [
    ['Apparence', [
    ['theme', 'Thème', { type: 'enum', values: labelled(THEMES) }],
    ['accent', 'Couleur d’accent', { type: 'enum', values: labelled(ACCENTS) }],
    ['density', 'Densité', { type: 'enum', values: labelled(DENSITIES) }],
    ['textScale', 'Taille du texte', slider(.85, 1.3, .05, '×')],
    ['animations', 'Animations de l’interface', bool]]],
  ['Menus', [
    ['menuSize', 'Taille des menus et boutons', { type: 'enum', values: labelled(MENU_SIZES) }],
    ['layout', 'Disposition des panneaux', { type: 'enum', values: labelled(LAYOUTS) }],
    ['toolbarLabels', 'Libellés de la barre', { type: 'enum', values: labelled(TOOLBAR_LABELS) }],
    ['viewbar', 'Place de la barre de la vue', { type: 'enum', values: labelled(VIEWBAR_PLACES) }],
    ['aiDock', 'Emplacement de l’assistant', { type: 'enum', values: labelled(AI_DOCKS) }]]],
  ['Panneaux', [
    ['showLeft', 'Bibliothèque et hiérarchie', bool],
    ['showRight', 'Inspecteur', bool],
    ['showHelp', 'Rappel des commandes dans la vue', bool]]],
  ['Vue 3D', [
    ['pointer', 'Pointeur', { type: 'enum', values: labelled(POINTERS) }],
    ['floorGrid', 'Grille au sol', bool],
    ['gridStep', 'Pas de la grille', numbers([.1, .25, .5, 1], v => `${v} m`)],
    ['gridOpacity', 'Opacité de la grille', slider(.05, .8, .01)],
    ['gizmoSize', 'Taille de la poignée', slider(.5, 1.6, .05, '×')],
    ['boxes', 'Contour de la sélection', bool],
    ['cameraHelper', 'Repère de la caméra du précalcul', bool],
    ['guides', 'Lignes de composition (tiers)', bool],
    ['frame', 'Cadre de diffusion', numbers(['off', '16:9', '16:10', '21:9', '9:16'], v => (v === 'off' ? t('Aucun') : v))],
    ['fov', 'Champ de vision de la vue libre (0 : scène)', slider(0, 90, 1, '°')]]],
  ['Aimantation', [
    ['snapMove', 'Déplacement', numbers([0, .01, .05, .1, .25, .5, 1], v => (v ? `${v} m` : t('Selon la taille')))],
    ['snapRotate', 'Rotation', numbers([1, 5, 15, 45, 90], v => `${v}°`)],
    ['snapScale', 'Échelle', numbers([.01, .05, .1, .25], v => String(v))]]]
];

export function createPrefsDialog(root, getPrefs, onChange) {
  const body = el('div', { className: 'ed-prefs-body' });
  const reset = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Réinitialiser') });
  const close = el('button', { type: 'button', className: 'ed-button primary', textContent: t('Fermer') });
  const dialog = el('dialog', { className: 'ed-dialog ed-prefs', ariaLabel: t('Paramètres') },
    el('h2', { textContent: t('Paramètres') }), el('p', { className: 'ed-hint', textContent: t('Chaque choix s’applique aussitôt : regardez l’éditeur derrière ce volet.') }), body, el('div', { className: 'ed-dialog-actions' }, reset, close));
  root.append(dialog);

  function render() {
    const prefs = getPrefs();
    const level = el('div', { className: 'ed-prefs-level', role: 'group', ariaLabel: t('Niveau') }, ...[['simple', 'Simple', 'L’essentiel : ajouter, placer, enregistrer.'], ['advanced', 'Avancé', 'Ajoute les réglages fins et la structure.'], ['expert', 'Expert', 'Montre aussi les identifiants et l’export.']].map(([mode, label, help]) => {
      const source = root.querySelector(`[data-editor-mode="${mode}"]`);
      const node = el('button', { type: 'button', className: 'ed-prefs-choice' }, el('strong', { textContent: t(label) }), el('small', { textContent: t(help) }));
      node.setAttribute('aria-pressed', source?.getAttribute('aria-pressed') ?? 'false');
      node.addEventListener('click', () => { source?.click(); for (const other of level.children) other.setAttribute('aria-pressed', String(other === node)); });
      return node;
    }));
    const redo = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Refaire les vignettes') });
    redo.addEventListener('click', async () => { await forgetPictures(); location.reload(); });
    const memory = el('section', { className: 'ed-section' }, el('h3', { textContent: t('Niveau') }), level, redo);
    body.replaceChildren(memory, ...sections().map(([title, rows]) => el('section', { className: 'ed-section' }, el('h3', { textContent: t(title) }),
      ...rows.map(([key, label, rule]) => field(`pref-${key}`, rule, prefs[key], {
        label,
        // Les listes renvoient du texte : la valeur reprend le type de la valeur par défaut.
        onCommit: value => onChange({ ...getPrefs(), [key]: typeof DEFAULT_PREFS[key] === 'number' ? Number(value) : value })
      })))));
  }
  reset.addEventListener('click', () => { onChange({ ...DEFAULT_PREFS }); render(); });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  return { show() { if (document.querySelector('dialog[open]')) return; render(); dialog.showModal(); }, refresh() { if (dialog.open) render(); } };
}
