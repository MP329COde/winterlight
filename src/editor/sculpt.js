// Sculpter le sol au clic : chaque clic monte une bosse, Maj+clic la redescend. Les points sont gardés
// dans un seul élément « Relief » (64 au plus) ; « Annuler » revient clic par clic.
import { t } from '../i18n.js';
import { el } from './fields.js';

const round = v => Math.round(v * 100) / 100;

// Ajoute (ou retire, step négatif) de la hauteur au point visé, en reprenant la bosse voisine s'il y en a une.
export function sculptPoints(points, x, z, step, brush) {
  const near = points.findIndex(point => Math.hypot(point[0] - x, point[1] - z) < brush * .35);
  if (near >= 0) {
    const height = round(Math.min(15, points[near][2] + step));
    return height <= 0 ? points.filter((_, i) => i !== near) : points.map((point, i) => i === near ? [point[0], point[1], height] : point);
  }
  return step > 0 && points.length < 64 ? [...points, [round(x), round(z), round(step)]] : points;
}

export function startSculpting(ed, { say }) {
  const viewport = ed.viewport;
  if (!viewport || viewport.clickTool || ed.frozen()) return;
  let id = ed.selection?.kind === 'element' && ed.doc.elements.find(item => item.id === ed.selection.id && item.type === 'terrain' && item.params.item === 'sculpt')?.id;
  const brush = el('input', { type: 'number', min: '.5', max: '8', step: '.5', value: '2', ariaLabel: t('Largeur du pinceau') });
  const force = el('input', { type: 'number', min: '.05', max: '1', step: '.05', value: '.25', ariaLabel: t('Force') });
  const stop = () => { bar.remove(); window.removeEventListener('keydown', onKey, true); viewport.clickTool = null; viewport.canvas.style.cursor = ''; };
  const bar = el('div', { className: 'ed-hang', role: 'toolbar', ariaLabel: t('Sculpter le sol') },
    el('strong', { textContent: t('Cliquez pour monter, Maj+clic pour creuser') }), el('label', {}, t('Largeur du pinceau'), brush), el('label', {}, t('Force'), force),
    el('button', { type: 'button', className: 'ed-button primary', textContent: t('Terminer'), onclick: () => stop() }));
  const onKey = event => { if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); stop(); } };
  window.addEventListener('keydown', onKey, true);
  viewport.canvas.parentElement.append(bar);
  viewport.canvas.style.cursor = 'crosshair';
  viewport.clickTool = event => {
    const [x, , z] = viewport.pointAt(event);
    const element = ed.doc.elements.find(item => item.id === id);
    const step = Number(force.value) * (event.shiftKey ? -1 : 1), radius = element?.params.radius ?? Number(brush.value);
    const origin = element?.position ?? [round(x), 0, round(z)];
    const points = sculptPoints(element?.params.points ?? [], x - origin[0], z - origin[2], step, radius);
    if (!element) {
      if (!points.length) return;
      const before = new Set(ed.doc.elements.map(item => item.id));
      ed.addElement('terrain', { at: origin, scale: [1, 1, 1], label: 'Relief sculpté', params: { item: 'sculpt', radius, points } });
      id = ed.doc.elements.find(item => !before.has(item.id))?.id;
    } else {
      ed.updateElement(id, item => { item.params.points = points; item.params.radius = Number(brush.value); }, 'element');
    }
    ed.select(null);
    say(t('Relief mis à jour ({count} points).', { count: points.length }), 'success');
  };
}
