// Commandes d'une maison dans l'éditeur : un panneau court sur la sélection, et une barre dans la vue
// tant qu'on est à l'intérieur.
import './house-panel.css';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { LIMITS, ROOF_LABELS, ROOF_TYPES } from '../house/plan.js';
import { tooSmall } from '../house/lifesize.js';
import { lifeScale } from '../house/life-scale.js';

const PARTS = [['front', 'Avant'], ['back', 'Arrière'], ['left', 'Gauche'], ['right', 'Droite'], ['roof', 'Toit'], ['floors', 'Plafonds'], ['partitions', 'Cloisons']];
const button = (text, run, className = 'ed-button secondary', pressed) => {
  const node = el('button', { type: 'button', className, textContent: text, onclick: run });
  if (pressed !== undefined) node.setAttribute('aria-pressed', String(pressed));
  return node;
};
const segment = items => el('div', { className: 'maisonp-seg', role: 'group' }, ...items.map(([text, on, run]) => button(text, run, 'maisonp-chip', on)));
const floorsOf = element => element.type === 'customhouse' ? element.params.plan.blocks[0].floors : element.params.stories ?? 1;

// Dehors ou dedans, et à quel étage.
function viewControls(ed, element) {
  const inside = ed.viewport.inside === element.id, floors = floorsOf(element);
  return [
    segment([[t('Extérieur'), !inside, () => { if (inside) ed.toggleInside(element.id); }], [t('Intérieur'), inside, () => { if (!inside) ed.toggleInside(element.id, 0); }]]),
    inside && floors > 1 && element.type === 'customhouse' ? segment(Array.from({ length: floors }, (_, floor) =>
      [floor ? `${t('Étage')} ${floor}` : t('Rez-de-chaussée'), ed.viewport.insideFloor === floor, () => ed.toggleInside(element.id, floor)])) : null
  ].filter(Boolean);
}

// Meubles sortis d'une maison avant la correction d'échelle : encore à la taille du catalogue.
export function oversized(doc, house) {
  if (house.type !== 'customhouse') return [];
  const block = house.params.plan.blocks[0];
  return doc.elements.filter(item => item.home === house.id && lifeScale(block, item) < 1 && item.scale[0] > lifeScale(block, item) * 1.2 * house.scale[0]);
}

export function houseSection(ed, element) {
  const big = oversized(ed.doc, element);
  const custom = element.type === 'customhouse';
  const plan = custom ? element.params.plan : null, inside = ed.viewport.inside === element.id;
  const roof = custom ? el('select', { onchange: event => ed.changeHouse(element.id, 'roof', event.target.value) },
    ...ROOF_TYPES.map(type => el('option', { value: type, textContent: t(ROOF_LABELS[type]), selected: plan.blocks[0].roof.type === type }))) : null;
  const removed = plan?.interior.removed ?? [];
  return el('div', { className: 'maisonp' },
    button(`🏠 ${custom ? t('Modifier la maison…') : t('Changer la taille et la forme…')}`, () => custom ? ed.openHouse(element.id) : ed.shapeHouse(element.id), 'ed-button primary'),
    ...viewControls(ed, element),
    custom ? el('div', { className: 'maisonp-row' }, el('span', { textContent: t('Étages') }),
      el('div', { className: 'maisonp-step' },
        Object.assign(button('−', () => ed.changeHouse(element.id, 'floor', -1), 'maisonp-chip'), { disabled: floorsOf(element) <= 1, title: t('Retirer un étage') }),
        el('strong', { textContent: String(floorsOf(element)) }),
        Object.assign(button('+', () => ed.changeHouse(element.id, 'floor', 1), 'maisonp-chip'), { disabled: floorsOf(element) >= LIMITS.floors, title: t('Ajouter un étage') }))) : null,
    custom ? el('div', { className: 'maisonp-row' }, el('span', { textContent: t('Toit') }), roof) : null,
    custom ? el('details', { className: 'maisonp-walls', open: removed.length > 0 || inside },
      el('summary', { textContent: t('Retirer pour voir dedans') }),
      el('div', { className: 'maisonp-seg' }, button(t('Devant la caméra'), () => ed.toggleWall(element.id, 'facing'), 'maisonp-chip'),
        ...PARTS.map(([part, label]) => button(t(label), () => ed.toggleWall(element.id, part), 'maisonp-chip', removed.includes(part))))) : null,
    custom && tooSmall(plan) ? button(t('Agrandir à taille réelle'), () => ed.growHouse(element.id), 'ed-button primary') : null,
    big.length ? button(`${t('Meubles à taille réelle')} (${big.length})`, () => ed.fitFurniture(element.id)) : null,
    el('details', { className: 'maisonp-more' }, el('summary', { textContent: t('Autres actions') }),
      button(t('Créer un fond avec cette maison'), () => ed.sceneFromHouse(element))));
}

export function renderHouseBar(ed, ui) {
  const host = ui.canvas?.parentElement;
  if (!host) return;
  host.querySelector(':scope > .maisonp-bar')?.remove();
  const element = ed.viewport?.inside && ed.doc.elements.find(item => item.id === ed.viewport.inside);
  if (!element) return;
  host.append(el('div', { className: 'maisonp-bar' },
    el('strong', { textContent: element.name || t('Maison') }),
    ...viewControls(ed, element),
    button(t('Murs et toit…'), () => ed.select({ kind: 'element', id: element.id })),
    el('details', { className: 'maisonp-more' }, el('summary', { textContent: t('Fond') }),
      button(t('Garder cette vue pour le fond'), () => ed.keepView(), 'ed-button secondary'),
      button(t('Nouveau fond d’ici'), () => ed.sceneFromHouse(element), 'ed-button primary'))));
}
