// Accrocher des décorations à la main : chaque clic en pose une là où l'on vise (branche, rampe, manteau).
// Échap ou « Terminer » rend la main.
import * as THREE from 'three';
import { ELEMENT_TYPES } from '../scene-data.js';
import { t } from '../i18n.js';
import { el } from './fields.js';

const COLORS = ['#b3202a', '#c9a45c', '#dfe6ee', '#28508f', '#2f6b45'];
const ITEMS = ELEMENT_TYPES.ornament.valueLabels.item;

// Point visé, avancé vers l'œil d'un rayon pour que la décoration ne soit pas noyée dans le feuillage.
export function hangPoint(viewport, x, y, size) {
  const rect = viewport.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1), viewport.camera);
  const hit = ray.intersectObjects(viewport.engine.scene.children, true).find(item => {
    const material = [item.object.material].flat()[0];
    if (!item.object.isMesh || !material || material.blending === THREE.AdditiveBlending || (material.transparent && material.opacity < .9)) return false;
    for (let o = item.object; o; o = o.parent) if (!o.visible || o === viewport.helpers) return false;
    return true;
  });
  if (!hit) return null;
  const point = hit.point.clone().addScaledVector(ray.ray.direction, -size * .6);
  point.y += size * .7;
  return point.toArray().map(v => Math.round(v * 1000) / 1000);
}

export function startHanging(ed, { say }) {
  const viewport = ed.viewport;
  if (!viewport || viewport.clickTool || ed.frozen()) return;
  const choice = { item: 'bauble', color: COLORS[0], size: .11, mix: true };
  let count = 0;
  const select = el('select', { ariaLabel: t('Décoration') }, ...Object.entries(ITEMS).map(([value, label]) => el('option', { value, textContent: t(label) })));
  select.addEventListener('change', () => { choice.item = select.value; });
  const swatches = COLORS.map((color, i) => {
    const node = el('button', { type: 'button', className: 'ed-hang-color', ariaLabel: color, ariaPressed: String(!i) });
    node.style.background = color;
    node.addEventListener('click', () => { choice.color = color; choice.mix = false; mix.checked = false; for (const other of swatches) other.setAttribute('aria-pressed', String(other === node)); });
    return node;
  });
  const mix = el('input', { type: 'checkbox', checked: true });
  mix.addEventListener('change', () => { choice.mix = mix.checked; });
  const size = el('input', { type: 'number', min: '0.05', max: '0.3', step: '0.01', value: String(choice.size), ariaLabel: t('Taille'), title: t('Taille de la décoration en mètres') });
  size.addEventListener('change', () => { choice.size = Math.max(.05, Math.min(.3, Number(size.value) || choice.size)); size.value = String(choice.size); });
  const stop = () => { bar.remove(); window.removeEventListener('keydown', onKey, true); viewport.clickTool = null; viewport.canvas.style.cursor = ''; };
  const bar = el('div', { className: 'ed-hang', role: 'toolbar', ariaLabel: t('Accrocher des décorations') },
    el('strong', { textContent: t('Cliquez pour accrocher') }), select, ...swatches, el('label', {}, mix, t('Couleurs mêlées')), size,
    el('button', { type: 'button', className: 'ed-button primary', textContent: t('Terminer'), onclick: stop }));
  const onKey = event => { if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); stop(); } };
  window.addEventListener('keydown', onKey, true);
  viewport.canvas.parentElement.append(bar);
  viewport.canvas.style.cursor = 'crosshair';
  viewport.clickTool = event => {
    const at = hangPoint(viewport, event.clientX, event.clientY, choice.size);
    if (!at) { say(t('Visez une branche ou une surface.'), 'error'); return; }
    const color = choice.mix ? COLORS[count % COLORS.length] : choice.color;
    const before = new Set(ed.doc.elements.map(item => item.id));
    ed.addElement('ornament', { at, label: choice.item === 'bauble' ? 'Boule' : ITEMS[choice.item], params: { item: choice.item, color, size: choice.size } });
    // La sélection suivrait chaque pose et masquerait l'arbre : on la retire.
    if (ed.doc.elements.some(item => !before.has(item.id))) { count++; ed.select(null); say(t('{count} décorations accrochées.', { count }), 'success'); }
  };
}
