// Panneau d'une eau (lac, étang, rivière) : allures prêtes, et réglages rangés par thème.
import { WATER_GROUPS, WATER_PRESETS, applyWaterPreset } from '../water-look.js';
import { el } from './fields.js';
import { t } from '../i18n.js';

// Les champs (marqués data-param) répartis : ceux de l'élément d'abord, puis chaque thème de l'eau.
export function paramSections(nodes, groupOf) {
  const bins = new Map([[null, []], ...WATER_GROUPS.map(([id]) => [id, []])]);
  for (const node of nodes) bins.get(groupOf(node.dataset.param) ?? null).push(node);
  return [['Paramètres', bins.get(null)], ...WATER_GROUPS.map(([id, title]) => [title, bins.get(id)])].filter(([, list]) => list.length);
}

export function waterPresets(params, choose) {
  return el('div', { className: 'ed-actions', role: 'group', ariaLabel: t('Allure de l’eau') }, ...WATER_PRESETS.map(([id, label]) => {
    const button = el('button', { type: 'button', className: 'ed-button secondary', textContent: t(label) });
    button.dataset.water = id;
    button.addEventListener('click', () => choose(applyWaterPreset(params, id)));
    return button;
  }));
}
