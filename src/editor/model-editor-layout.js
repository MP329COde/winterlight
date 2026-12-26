// Structure de la page de l'atelier 3D (classes te-* de tree-editor.css).
import { el } from './fields.js';
import { setIcon } from './icons.js';
import { t } from '../i18n.js';

export const toolButton = (label, action, className = 'ed-button secondary', title = '') => {
  const node = el('button', { type: 'button', className, textContent: label, title });
  node.dataset.action = action;
  return node;
};

export function buildModelLayout() {
  const ui = {};
  const b = (key, label, className, title) => (ui[key] = toolButton(label, key, className, title));
  ui.search = el('input', { type: 'search', className: 'te-search', placeholder: t('Rechercher un objet'), ariaLabel: t('Rechercher un objet') });
  ui.list = el('ul', { className: 'te-list', role: 'listbox', ariaLabel: t('Objets 3D') });
  ui.file = el('input', { type: 'file', accept: '.glb,.gltf,.json', multiple: true, hidden: true });
  ui.title = el('h2', { className: 'te-title' });
  ui.sub = el('code', { className: 'te-id' });
  ui.status = el('p', { className: 'te-status', role: 'status' });
  ui.canvas = el('canvas', { className: 'te-canvas' });
  ui.parts = el('div', { className: 'me-section' });
  ui.fields = el('div', { className: 'me-section' });
  ui.stats = el('p', { className: 'te-help' });
  ui.palette = el('select', { ariaLabel: t('Palette de la variante') });
  ui.blenderState = el('p', { className: 'te-help' });
  ui.dialog = el('dialog', { className: 'ed-dialog' });
  ui.blender = el('div', { className: 'me-section' },
    el('p', { className: 'ed-eyebrow', textContent: 'BLENDER' }), ui.blenderState,
    el('div', { className: 'me-actions' },
      b('blenderOpen', t('Ouvrir dans Blender')), b('blenderBuild', t('Construire avec Blender')),
      b('blenderPull', t('Récupérer la sélection')), b('blenderInstall', t('Installer l’extension'))));
  ui.recipeOnly = el('div', {}, ui.parts, ui.fields,
    el('div', { className: 'me-section' }, el('p', { className: 'ed-eyebrow', textContent: t('VARIANTE DE COULEURS') }),
      el('div', { className: 'me-row' }, ui.palette, b('variant', t('Créer la variante')))));
  ui.modes = [['translate', t('Déplacer')], ['rotate', t('Tourner')], ['scale', t('Dimensionner')]].map(([mode, label]) => {
    const node = toolButton(label, mode, 'ed-tool');
    node.setAttribute('aria-pressed', String(mode === 'translate'));
    return node;
  });
  ui.snap = toolButton(t('Aimant'), 'snap', 'ed-tool', t('Pas de 5 cm et de 15°'));
  ui.snap.setAttribute('aria-pressed', 'false');
  ui.element = el('div', { className: 'te ce me' },
    el('aside', { className: 'te-side' },
      el('div', { className: 'te-side-head' }, el('p', { className: 'ed-eyebrow', textContent: t('OBJETS 3D') })),
      ui.search, ui.list,
      el('div', { className: 'te-side-actions' }, b('create', t('Nouvel objet'), 'ed-button primary'), b('importFile', t('Importer')),
        b('duplicate', t('Dupliquer')), b('remove', t('Supprimer'), 'ed-button danger')), ui.file),
    el('section', { className: 'te-main' },
      el('header', { className: 'te-head' },
        el('div', { className: 'te-head-text' }, el('div', { className: 'te-title-row' }, ui.title), el('div', { className: 'te-sub' }, ui.sub)),
        el('div', { className: 'te-head-actions' }, b('undo', t('Annuler'), 'ed-tool', t('Annuler (Ctrl+Z)')), b('redo', t('Rétablir'), 'ed-tool', t('Rétablir (Ctrl+Maj+Z)')),
          b('revert', t('Revenir')), b('save', t('Enregistrer'), 'ed-button primary'))),
      el('div', { className: 'te-stage ce-stage' }, ui.canvas,
        el('div', { className: 'te-stage-tools' }, el('div', { className: 'te-segment' }, ...ui.modes), ui.snap, b('frame', t('Cadrer'), 'ed-tool'))),
      ui.status),
    el('aside', { className: 'te-inspector' }, ui.stats,
      el('div', { className: 'me-actions' }, b('place', t('Ajouter à la scène'), 'ed-button primary'), b('download', t('Télécharger .glb')),
        b('askAi', t('Demander à l’IA'))),
      ui.recipeOnly, ui.blender),
    ui.dialog);
  for (const [key, icon] of [['undo', 'undo'], ['redo', 'redo'], ['askAi', 'sparkles']]) setIcon(ui[key], icon, ui[key].textContent);
  return ui;
}
