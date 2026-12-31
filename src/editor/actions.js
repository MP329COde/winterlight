// Menu d'actions d'un objet (clic droit dans la vue ou la hiérarchie, touche Menu).
import { keyName } from './keymap.js';
import { openMenu } from './menu.js';
import { t } from '../i18n.js';

export function openObjectMenu(ed, ui, x, y) {
  const items = ed.selectedItems;
  if (!items.length) {
    openMenu(ui.root, { x, y, label: t('Actions'), items: [
      { label: t('Ajouter un élément…'), icon: 'plus', run: () => ed.showLibrary('add') },
      { label: t('Catalogue de modèles…'), icon: 'cube', run: () => ed.catalog.open() },
      { label: t('Dessiner une guirlande…'), icon: 'stringlights', run: () => ed.garland.start() },
      { label: t('Dessiner une clôture…'), icon: 'wirefence', run: () => ed.fence.start() },
      { label: t('Dessiner une rivière…'), icon: 'river', run: () => ed.river.start() },
      { label: t('Coller'), keys: 'Ctrl+V', icon: 'copy', run: () => ed.paste() },
      '-',
      { label: t('Comparer à une photo…'), icon: 'image', run: () => ed.comparePhoto() },
      { label: t('Tout sélectionner'), keys: 'Ctrl+A', disabled: !ed.doc.elements.length, run: () => ed.selectAll() },
      { label: t('Utiliser la vue comme caméra'), icon: 'camera', run: () => ed.mutate(d => { d.camera = ed.viewport.currentCamera(); }, 'camera') }
    ] });
    return;
  }
  const element = !ed.extras.length && ed.selection.kind === 'element' ? ed.doc.elements.find(item => item.id === ed.selection.id) : null;
  const elements = ed.selectedElements();
  openMenu(ui.root, { x, y, label: t('Actions'), items: [
    element && { label: t('Personnaliser…'), icon: 'sliders', run: () => ed.customize(element) },
    { label: t('Cadrer'), keys: keyName(ed.studio.prefs.keys, 'focus'), icon: 'target', run: () => ed.viewport.focus() },
    { label: t('Déplacer'), keys: keyName(ed.studio.prefs.keys, 'translate'), icon: 'move', run: () => ed.setGizmo('translate') },
    { label: t('Tourner'), keys: keyName(ed.studio.prefs.keys, 'rotate'), icon: 'rotate', run: () => ed.setGizmo('rotate') },
    { label: t('Mettre à l’échelle'), keys: keyName(ed.studio.prefs.keys, 'scale'), icon: 'scale', run: () => ed.setGizmo('scale') },
    '-',
    element?.type === 'customhouse' && { label: t('Modifier la maison…'), icon: 'house', run: () => ed.openHouse(element.id) },
    element?.type === 'house' && { label: t('Changer la taille et la forme…'), icon: 'house', run: () => ed.shapeHouse(element.id) },
    (element?.type === 'customhouse' || element?.type === 'house') && { label: ed.viewport.inside === element.id ? t('Ressortir de la maison') : t('Entrer dans la maison'), icon: 'house', run: () => ed.toggleInside(element.id) },
    element && { label: t('Aligner des copies…'), icon: 'split', run: () => ed.align() },
    { label: t('Dupliquer'), keys: 'Ctrl+D', icon: 'copy', run: () => ed.duplicate() },
    (elements.length || items.some(item => item.kind === 'base')) && { label: t('Copier'), keys: 'Ctrl+C', run: () => ed.copy() },
    elements.length && { label: t('Couper'), keys: 'Ctrl+X', run: () => ed.cut() },
    { label: t('Coller'), keys: 'Ctrl+V', run: () => ed.paste() },
    '-',
    elements.length > 1 && { label: t('Grouper'), keys: 'Ctrl+G', run: () => ed.group() },
    elements.some(item => item.group) && { label: t('Dégrouper'), keys: 'Ctrl+Maj+G', run: () => ed.ungroup() },
    elements.length && { label: elements.every(item => item.locked) ? t('Déverrouiller') : t('Verrouiller'), keys: keyName(ed.studio.prefs.keys, 'lock'), run: () => ed.toggleLock() },
    elements.length && { label: t('Poser au sol'), icon: 'download', run: () => ed.dropToFloor() },
    elements.length > 1 && { label: t('Poser sur le dernier choisi'), run: () => ed.putOnTop() },
    elements.some(item => item.type === 'primitive') && { label: t('En faire un objet'), icon: 'cube', run: () => ed.objectFromSelection() },
    elements.length > 1 && { label: t('Aligner et répartir…'), icon: 'split', run: () => openAlignMenu(ed, ui, x, y) },
    { label: t('Masquer / afficher'), keys: keyName(ed.studio.prefs.keys, 'hide'), icon: 'eyeoff', run: () => ed.toggleHidden() },
    { label: t('Désélectionner'), keys: 'Échap', run: () => ed.select(null) },
    '-',
    { label: t('Supprimer'), keys: 'Suppr', icon: 'trash', danger: true, run: () => ed.deleteSelection() }
  ] });
}

export const ALIGN_ACTIONS = [
  ['Aligner à gauche', 'x', 'min'], ['Centrer en largeur', 'x', 'center'], ['Aligner à droite', 'x', 'max'],
  ['Aligner au fond', 'z', 'min'], ['Centrer en profondeur', 'z', 'center'], ['Aligner devant', 'z', 'max'],
  ['Aligner les bases', 'y', 'min'], ['Aligner les sommets', 'y', 'max'],
  ['Répartir en largeur', 'x'], ['Répartir en profondeur', 'z']
];
export const runAlign = (ed, axis, edge) => edge ? ed.alignSelection(axis, edge) : ed.distributeSelection(axis);
function openAlignMenu(ed, ui, x, y) {
  openMenu(ui.root, { x, y, label: t('Aligner et répartir…'), items: ALIGN_ACTIONS.map(([label, axis, edge]) => ({ label: t(label), run: () => runAlign(ed, axis, edge) })) });
}

// Clic droit sur un objet : il devient la sélection, sauf s'il en fait déjà partie.
export function contextSelect(ed, hit) {
  if (!hit) { ed.select(null); return; }
  if (hit.kind === 'camera') { ed.viewport.selectCamera(); ed.selection = null; ed.extras = []; return; }
  if (!ed.isSelected(hit)) ed.selectGroup(hit);
}
