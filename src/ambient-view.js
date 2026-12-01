// Vue d'ambiance (économiseur d'écran, mode présentation) : léger travelling de caméra et horloge
// discrète. Le travelling est un panoramique-zoom très lent appliqué à l'image (CSS, composité par
// le GPU) : il vaut pour le rendu temps réel comme pour les boucles vidéo précalculées, sans coût
// de rendu. L'horloge se déplace un peu chaque minute (pas de marquage des écrans OLED/plasma).
const STYLE_ID = 'winterlight-ambient-style';
const CSS = `
@keyframes wl-drift {
  0%   { transform: scale(1.06) translate(-1.2%, .6%); }
  25%  { transform: scale(1.09) translate(.8%, -.4%); }
  50%  { transform: scale(1.07) translate(1.4%, .8%); }
  75%  { transform: scale(1.1) translate(-.6%, -.8%); }
  100% { transform: scale(1.06) translate(-1.2%, .6%); }
}
.wl-drift { animation: wl-drift 160s ease-in-out infinite; transform-origin: 50% 55%; will-change: transform; }
@media (prefers-reduced-motion: reduce) { .wl-drift { animation: none; transform: scale(1.02); } }
.wl-clock { position: absolute; z-index: 2; pointer-events: none; color: rgba(255, 248, 236, .78);
  font: 300 clamp(28px, 4.2vw, 72px)/1 "Cormorant Garamond", Georgia, serif; letter-spacing: .02em;
  font-variant-numeric: lining-nums tabular-nums; text-shadow: 0 2px 18px rgba(0, 0, 0, .55); transition: left 4s ease, top 4s ease, opacity 1.2s ease; }
.wl-clock small { display: block; margin-top: .35em; font: 400 clamp(11px, 1vw, 16px)/1.2 Inter, system-ui, sans-serif;
  letter-spacing: .08em; text-transform: uppercase; color: rgba(255, 248, 236, .6); }
`;

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID; style.textContent = CSS;
  document.head.append(style);
}

export function createAmbientView(container, canvas, { drift = true, clock = true, locale } = {}) {
  ensureStyle();
  const position = getComputedStyle(container).position;
  if (position === 'static') container.style.position = 'relative';
  container.style.overflow = 'hidden';
  let clockElement = null, timer = 0, slot = 0;
  const corners = [[.06, .78], [.72, .78], [.06, .08], [.72, .08], [.39, .82]];
  const tick = () => {
    if (!clockElement) return;
    const now = new Date();
    const time = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    const date = now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
    clockElement.innerHTML = `${time}<small>${date}</small>`;
    const minute = Math.floor(now.getTime() / 60e3);
    if (minute % 2 === 0 && slot !== minute) {
      slot = minute;
      const [x, y] = corners[(minute / 2) % corners.length];
      clockElement.style.left = `${(x + (Math.sin(minute) * .015)) * 100}%`;
      clockElement.style.top = `${(y + (Math.cos(minute) * .015)) * 100}%`;
    }
  };
  const api = {
    set({ drift: nextDrift = drift, clock: nextClock = clock } = {}) {
      drift = nextDrift; clock = nextClock;
      canvas.classList.toggle('wl-drift', !!drift);
      if (clock && !clockElement) {
        clockElement = document.createElement('div');
        clockElement.className = 'wl-clock'; clockElement.setAttribute('aria-hidden', 'true');
        clockElement.style.left = '6%'; clockElement.style.top = '78%';
        container.append(clockElement);
        tick(); timer = setInterval(tick, 10e3);
      } else if (!clock && clockElement) {
        clearInterval(timer); clockElement.remove(); clockElement = null;
      }
    },
    dispose() { clearInterval(timer); clockElement?.remove(); clockElement = null; canvas.classList.remove('wl-drift'); }
  };
  api.set();
  return api;
}
