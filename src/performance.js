// Paliers de cadence : en dernier recours, une cadence plus basse mais régulière vaut mieux qu'une
// cadence visée que la machine n'atteint pas (30 i/s tenus plutôt que 60 à 18 i/s irréguliers).
export const FPS_TIERS = [120, 60, 30, 20, 15];
// Cadence encore agréable et définition encore nette, gardées aussi longtemps que possible.
const SMOOTH_FPS = 30, SHARP_SCALE = .75;
const lowerTier = fps => FPS_TIERS.find(tier => tier < fps - .5);
const upperTier = (fps, max) => [...FPS_TIERS].reverse().find(tier => tier > fps + .5 && tier <= max);

// state.fps (facultatif) : plafond de cadence en vigueur ; limits.fps : celui qu'a demandé l'utilisateur.
export function adaptPerformance(state, fps, target, limits) {
  const slowSamples = fps < target * .75 ? (state.slowSamples || 0) + 1 : 0;
  const fastSamples = fps >= target * .95 ? (state.fastSamples || 0) + 1 : 0;
  const next = { ...state, slowSamples, fastSamples };
  const adaptsFps = state.fps !== undefined && limits.fps !== undefined && limits.adaptFps !== false;
  const floor = limits.adaptMinScale ?? .35;
  if (slowSamples >= 2) {
    next.slowSamples = 0;
    // L'occlusion ambiante d'abord : environ un cinquième de l'image, et sa perte se voit bien moins qu'une
    // image floue. Elle ne revient qu'à un changement de réglage, pour ne pas osciller.
    // Une image nette à 30 i/s régulières vaut mieux qu'une image floue à 60 : la définition ne descend
    // d'abord que jusqu'à SHARP_SCALE, la cadence cède ensuite, et le reste de la définition en dernier.
    const sharp = Math.max(floor, Math.min(SHARP_SCALE, (limits.scale ?? 1) - .1));
    const smaller = min => Math.max(min, Math.round((state.scale - .1) * 100) / 100);
    if (limits.ao && limits.adaptAo !== false && state.ao !== false) next.ao = false;
    else if (limits.adaptScale !== false && state.scale > sharp) next.scale = smaller(sharp);
    else if (limits.snow && limits.adaptSnow !== false && state.particles > 0) next.particles = Math.max(0, state.particles - 40);
    else if (adaptsFps && state.fps > SMOOTH_FPS) next.fps = lowerTier(state.fps);
    else if (limits.adaptScale !== false && state.scale > floor) next.scale = smaller(floor);
    else if (adaptsFps && lowerTier(state.fps)) next.fps = lowerTier(state.fps);
  } else if (fastSamples >= 6) {
    next.fastSamples = 0;
    if (adaptsFps && state.fps < limits.fps && state.scale >= limits.scale - .15) next.fps = upperTier(state.fps, limits.fps) ?? limits.fps;
    else if (limits.snow && state.particles < limits.particles) next.particles = Math.min(limits.particles, state.particles + 20);
    else if (state.scale < limits.scale) next.scale = Math.min(limits.scale, Math.round((state.scale + .05) * 100) / 100);
  }
  return next;
}
