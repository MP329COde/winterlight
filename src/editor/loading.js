// Écran d'attente Winterlight posé sur la vue pendant les opérations lentes. Ses animations ne font
// que déplacer et fondre des calques : le navigateur les poursuit pendant que le calcul bloque la page.
import './loading.css';
import { el } from './fields.js';
import { t } from '../i18n.js';

const MARK = '/Winterlight_design-systeme/assets/Logos/winterlight-mark.svg';
let veil = null, label = null, holds = 0, ready = () => true, fading = null;

export function mountLoading(host, settled) {
  ready = settled ?? ready;
  const flakes = Array.from({ length: 26 }, (_, i) => {
    const flake = el('i', { className: 'ed-flake' });
    const depth = .35 + ((i * 7) % 10) / 14;
    flake.style.cssText = `left:${(i * 37) % 101}%;--size:${(3 + depth * 5).toFixed(1)}px;--drift:${((i % 5) - 2) * 14}px;opacity:${depth.toFixed(2)};animation-duration:${(7 - depth * 4).toFixed(2)}s;animation-delay:-${((i * 53) % 60) / 10}s`;
    return flake;
  });
  label = el('p', { className: 'ed-loading-text' });
  veil = el('div', { className: 'ed-loading', role: 'status', hidden: true },
    ...flakes,
    el('div', { className: 'ed-loading-card' },
      el('img', { src: MARK, alt: '', width: 96, height: 96 }),
      label,
      el('div', { className: 'ed-garland-wait', ariaHidden: 'true' }, ...Array.from({ length: 9 }, () => el('i')))));
  host.append(veil);
}

// Laisse le navigateur peindre le voile avant un calcul bloquant (onglet caché : pas d'image, on n'attend pas).
const painted = () => new Promise(done => { requestAnimationFrame(() => requestAnimationFrame(done)); setTimeout(done, 120); });

function show(message) {
  if (!veil) return;
  clearTimeout(fading);
  label.textContent = message ?? t('Préparation de la scène…');
  veil.classList.remove('leaving');
  veil.hidden = false;
}

// Retiré quand la vue peut dessiner, et que plus personne ne l'attend.
function release() {
  if (!veil || holds) return;
  if (!ready()) { fading = setTimeout(release, 100); return; }
  veil.classList.add('leaving');
  fading = setTimeout(() => { veil.hidden = true; }, 220);
}

// Affiche l'écran ; renvoie la fonction qui le retire. `await` garantit qu'il est visible.
export async function holdLoading(message) {
  holds++;
  show(message);
  await painted();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds--;
    clearTimeout(fading);
    fading = setTimeout(release, 100);
  };
}

export async function whileLoading(message, task) {
  const done = await holdLoading(message);
  try { return await task(); } finally { done(); }
}
