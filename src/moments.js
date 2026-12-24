// Moments rares (options « momentSleigh », « momentDeer », « momentStar ») : traîneau dans le ciel, renne
// devant la fenêtre, étoile filante. Dessinés en SVG par-dessus l'aperçu : ils valent aussi bien pour
// les boucles précalculées que pour le temps réel, sans coût de rendu quand rien ne passe.
export const MOMENT_DELAYS = { rare: [240, 600], sometimes: [90, 240], often: [30, 90] };
const DURATION = { sleigh: 22, deer: 14, star: 1.6 };

export function enabledMoments(settings, hasWindow) {
  return [settings.momentSleigh && 'sleigh', settings.momentDeer && hasWindow && 'deer', settings.momentStar && 'star'].filter(Boolean);
}
export function nextDelay(frequency, random = Math.random) {
  const [min, max] = MOMENT_DELAYS[frequency] ?? MOMENT_DELAYS.rare;
  return min + random() * (max - min);
}

const sleigh = `<svg viewBox="0 0 220 50" fill="#0b0f18">
  <g id="d"><path d="M14 22c6-4 16-4 21 0l6-8 3 1-2 4 5 1-2 3-5-1-3 6 4 9h-3l-5-8-10 1-7 8h-3l5-10z"/>
  <path d="M40 13l-3-9m1 4l-5-3m7 0l4-4" stroke="#0b0f18" stroke-width="1.5" fill="none"/></g>
  <use href="#d" x="48" y="-3"/><use href="#d" x="96"/>
  <path d="M46 24L172 30" stroke="#0b0f18" stroke-width="1" fill="none"/>
  <path d="M166 22c2 14 14 16 34 14l6-18-8 2-4 8h-12l-4-12-6 1-2 9zM162 42c10 6 36 6 48-4l-2-2c-10 7-30 8-44 4z"/>
  <circle cx="183" cy="13" r="5"/></svg>`;
const deer = `<svg viewBox="0 0 100 100" fill="#05070c">
  <path d="M24 46c8-6 30-6 40-2l8-18c3-4 8-4 12 0l10 5-2 5-11 1-5 16c-1 8-5 12-9 13l3 32h-5l-7-30-18 1-5 29h-5l1-32c-4-3-6-8-6-13l-6-3z"/>
  <path d="M76 25l-6-18m2 7l-10-6m12 1l5-9m3 24l8-19m-4 9l12-6" stroke="#05070c" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;

const css = 'position:absolute;pointer-events:none;';

/**
 * `area()` renvoie, en fractions du conteneur, la zone où le ciel est visible :
 * { x, y, width, height, window } (window : vraie fenêtre, où un renne peut passer), ou null.
 */
export function createMoments(container, { area, getSettings, visible = () => !document.hidden }) {
  let layer = null, timer = 0;
  const clear = () => { layer?.remove(); layer = null; };
  function play(kind) {
    const zone = area();
    if (!zone || !visible()) return false;
    if (kind === 'deer' && !zone.window) return false;
    clear();
    layer = document.createElement('div');
    layer.className = 'moment'; layer.dataset.moment = kind; layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = `${css}z-index:1;overflow:hidden;left:${zone.x * 100}%;top:${zone.y * 100}%;width:${zone.width * 100}%;height:${zone.height * 100}%`;
    const actor = document.createElement('div');
    const seconds = DURATION[kind];
    let frames;
    if (kind === 'sleigh') {
      actor.innerHTML = sleigh;
      actor.style.cssText = `${css}width:${zone.window ? 55 : 14}%;left:0;top:${8 + Math.random() * 22}%`;
      frames = [{ left: zone.window ? '-55%' : '-14%', transform: 'translateY(0)' }, { transform: 'translateY(-14px)' }, { left: '100%', transform: 'translateY(6px)' }];
    } else if (kind === 'deer') {
      actor.innerHTML = deer;
      actor.style.cssText = `${css}height:62%;aspect-ratio:1;bottom:0;left:0;opacity:.92`;
      frames = [{ left: '-70%' }, { left: '22%', offset: .38 }, { left: '22%', offset: .66 }, { left: '110%' }];
    } else {
      actor.style.cssText = `${css}width:${zone.window ? 45 : 9}%;height:2px;border-radius:2px;background:linear-gradient(90deg,transparent,#fff);` +
        `filter:drop-shadow(0 0 4px #cfe4ff);left:${20 + Math.random() * 40}%;top:${8 + Math.random() * 30}%`;
      frames = [{ opacity: 0, transform: 'rotate(22deg) translateX(-60%)' }, { opacity: 1, offset: .3 }, { opacity: 0, transform: 'rotate(22deg) translateX(160%)' }];
    }
    const svg = actor.querySelector('svg');
    if (svg) svg.style.cssText = 'display:block;width:100%;height:100%';
    layer.append(actor); container.append(layer);
    const mine = layer;
    actor.animate(frames, { duration: seconds * 1000, easing: 'linear', fill: 'forwards' }).onfinish = () => { if (layer === mine) clear(); };
    return true;
  }
  function schedule() {
    clearTimeout(timer);
    const settings = getSettings();
    if (!enabledMoments(settings, true).length || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    timer = setTimeout(() => {
      const kinds = enabledMoments(getSettings(), !!area()?.window);
      if (kinds.length) play(kinds[Math.floor(Math.random() * kinds.length)]);
      schedule();
    }, nextDelay(settings.momentFrequency) * 1000);
  }
  let signature = '';
  return {
    play,
    /** À appeler quand les réglages changent : replanifie seulement si les moments ont changé. */
    refresh() {
      const settings = getSettings();
      const next = [settings.momentSleigh, settings.momentDeer, settings.momentStar, settings.momentFrequency, settings.scene, settings.photoIndex].join();
      if (next === signature) return;
      signature = next; clear(); schedule();
    },
    dispose() { clearTimeout(timer); clear(); }
  };
}
