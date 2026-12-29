// « Comparer à une photo » : la photo posée sur la vue (opacité ou rideau), une pipette et la lumière réglée d'après elle.
import './photo-compare.css';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { autoLight, imageStats } from './photo-math.js';

const pixels = (source, width = 96, height = 54) => {
  const canvas = el('canvas', { width, height }), context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(source, 0, 0, width, height);
  return context.getImageData(0, 0, width, height).data;
};
export const hex = data => `#${[0, 1, 2].map(i => data[i].toString(16).padStart(2, '0')).join('')}`;

export function openPhotoCompare(ed, ui, say, file) {
  const view = ui.canvas.parentElement;
  view.querySelector('.pc')?.pcClose();
  const url = URL.createObjectURL(file);
  const image = el('img', { src: url, alt: t('Photo de référence'), draggable: false });
  const layer = el('div', { className: 'pc-layer' }, image);
  const opacity = el('input', { type: 'range', min: 0, max: 1, step: .05, value: .5, ariaLabel: t('Opacité de la photo') });
  const curtain = el('input', { type: 'range', min: 0, max: 100, step: 1, value: 100, ariaLabel: t('Rideau') });
  const button = text => el('button', { type: 'button', className: 'ed-mini', textContent: t(text) });
  const pick = button('Pipette'), auto = button('Régler la lumière'), close = button('Fermer');
  const bar = el('div', { className: 'pc-bar' }, el('label', {}, el('span', { textContent: t('Opacité') }), opacity),
    el('label', {}, el('span', { textContent: t('Rideau') }), curtain), pick, auto, close);
  const box = el('div', { className: 'pc' }, layer, bar);
  const sync = () => { image.style.opacity = opacity.value; layer.style.clipPath = `inset(0 ${100 - curtain.value}% 0 0)`; };
  opacity.addEventListener('input', sync); curtain.addEventListener('input', sync);
  box.pcClose = () => { box.remove(); URL.revokeObjectURL(url); };
  close.addEventListener('click', box.pcClose);

  pick.addEventListener('click', () => {
    const on = box.classList.toggle('picking');
    pick.setAttribute('aria-pressed', String(on));
    if (on) { opacity.value = 1; curtain.value = 100; sync(); say(t('Cliquez une couleur de la photo.')); }
  });
  layer.addEventListener('pointerdown', event => {
    if (!box.classList.contains('picking')) return;
    const rect = image.getBoundingClientRect(), scale = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
    const x = (event.clientX - rect.left - (rect.width - image.naturalWidth * scale) / 2) / scale, y = (event.clientY - rect.top - (rect.height - image.naturalHeight * scale) / 2) / scale;
    const canvas = el('canvas', { width: 1, height: 1 }), context = canvas.getContext('2d');
    context.drawImage(image, x, y, 1, 1, 0, 0, 1, 1);
    const color = hex(context.getImageData(0, 0, 1, 1).data);
    box.classList.remove('picking'); pick.setAttribute('aria-pressed', 'false');
    navigator.clipboard?.writeText(color).catch(() => {});
    const element = ed.selection?.kind === 'element' ? ed.doc.elements.find(item => item.id === ed.selection.id) : null;
    const key = element && ['color', 'paper', 'wood', 'accent'].find(name => /^#/.test(element.params[name] ?? ''));
    if (key) { ed.updateElement(element.id, item => { item.params[key] = color; }, 'element'); say(t('Couleur {color} appliquée à l’élément choisi.', { color })); }
    else say(t('Couleur {color} copiée.', { color }));
  });

  auto.addEventListener('click', async () => {
    const url = await ed.thumbnail();
    if (!url) { say(t('Le rendu n’est pas encore prêt.'), 'error'); return; }
    const shot = new Image();
    shot.src = url;
    await shot.decode();
    const render = imageStats(pixels(shot));
    const settings = { ...ed.baseSettings, ...ed.doc.settings };
    ed.mutate(doc => { Object.assign(doc.settings, autoLight(imageStats(pixels(image)), render, settings)); }, 'settings');
    say(t('Lumière rapprochée de la photo. Relancez pour affiner, ou annulez.'));
  });

  view.append(box);
  sync();
}

export function pickPhoto(ed, ui, say) {
  const input = el('input', { type: 'file', accept: 'image/*' });
  input.addEventListener('change', () => { if (input.files[0]) openPhotoCompare(ed, ui, say, input.files[0]); });
  input.click();
}
