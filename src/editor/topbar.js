// Barre du haut : nom de la scène, annuler, rétablir, essayer, enregistrer et « ⋯ » (tout le reste, par groupes).
// Les fonctions Déplacer / Tourner / Taille sont posées en bas de la vue ; sous 1100 px, les colonnes deviennent des tiroirs.
import './topbar.css';
import { openMenu } from './menu.js';
import { setIcon } from './icons.js';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { isNative } from '../studio/native.js';

export const NARROW = '(max-width: 1100px)';
export function mountTopbar(ed, ui) {
  const more = el('button', { type: 'button', className: 'ed-tool', id: 'ed-more', title: t('Plus d’actions'), ariaLabel: t('Plus d’actions') });
  setIcon(more, 'more');
  ui.save.after(more);
  const transform = ui.root.querySelector('.ed-top .ed-transform');
  ui.canvas.parentElement.append(transform);
  ui.preview.classList.add('ed-try');

  const press = node => () => node.click();
  // Entrées d'un groupe : les vides tombent, et un groupe vide aussi.
  function menu() {
    const full = ui.root.dataset.mode !== 'simple', web = !isNative(), scene = ed.tab !== 'trees' && ed.tab !== 'trace';
    const report = ui.root.querySelector('#ed-report-defect');
    const groups = [
      [{ label: t('Nouvelle scène'), icon: 'plus', hint: t('Vide, ambiance, décor 3D ou copie d’une scène'), run: () => ed.newScene() },
        web && { label: t('Scène d’après une photo'), icon: 'image', run: () => ui.importPhoto.click() },
        scene && { label: t('Caméra d’après une photo'), icon: 'camera', run: () => ed.cameraFromPhoto() },
        { label: t('Importer une scène'), icon: 'download', hint: t('scene.json et ses modèles'), run: () => ui.importSceneFiles.click() },
        scene && full && { label: t('Exporter le JSON'), run: press(ui.exportJson) },
        scene && full && { label: t('Précalculer le fond'), disabled: ui.bake.disabled, run: press(ui.bake) }],
      [scene && { label: t('Historique'), icon: 'reset', run: press(ui.historyButton) },
        scene && full && { label: t('Comparer en deux moitiés'), run: press(ui.split) },
        scene && full && { label: ui.snap.getAttribute('aria-pressed') === 'true' ? t('Ne plus aimanter à la grille') : t('Aimanter à la grille'), run: press(ui.snap) },
        scene && full && { label: t('Labo'), run: press(ui.labButton) },
        !web && full && ed.trace && { label: t('Tracé photo'), icon: 'image', hint: t('Expérimental'), run: () => ed.setTab('trace') }],
      [web && ed.connectAi && { label: t('Connecter mon IA'), icon: 'sparkles', run: () => ed.connectAi() },
        report && { label: t('Signaler un défaut'), run: press(report) },
        { label: t('Aide'), keys: 'F1', run: press(ui.helpButton) }]
    ].map(group => group.filter(Boolean)).filter(group => group.length);
    return groups.flatMap((group, i) => i ? ['-', ...group] : group);
  }
  more.addEventListener('click', () => {
    const rect = more.getBoundingClientRect();
    openMenu(ui.root, { x: rect.right - 260, y: rect.bottom + 4, label: t('Plus'), items: menu() });
  });

  // Tiroirs : un seul ouvert, fermé par un clic sur la vue ou Échap.
  const narrow = matchMedia(NARROW);
  const drawer = side => {
    ui.root.classList.toggle('drawer-left', side === 'left');
    ui.root.classList.toggle('drawer-right', side === 'right');
    ui.drawerLeft.setAttribute('aria-pressed', String(side === 'left'));
    ui.drawerRight.setAttribute('aria-pressed', String(side === 'right'));
  };
  ui.drawerLeft.addEventListener('click', () => drawer(ui.root.classList.contains('drawer-left') ? '' : 'left'));
  ui.drawerRight.addEventListener('click', () => drawer(ui.root.classList.contains('drawer-right') ? '' : 'right'));
  ui.canvas.addEventListener('pointerdown', () => drawer(''));
  addEventListener('keydown', event => { if (event.key === 'Escape' && (ui.root.classList.contains('drawer-left') || ui.root.classList.contains('drawer-right'))) drawer(''); }, { capture: true });
  narrow.addEventListener('change', () => drawer(''));
  ui.openDrawer = side => { if (narrow.matches) drawer(side); else ed.studio?.setPrefs({ ...ed.studio.prefs, [side === 'left' ? 'showLeft' : 'showRight']: true }); };
}
