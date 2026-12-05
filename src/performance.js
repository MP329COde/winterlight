// Paliers de cadence : en dernier recours, une cadence plus basse mais régulière vaut mieux qu'une
// cadence visée que la machine n'atteint pas (30 i/s tenus plutôt que 60 à 18 i/s irréguliers).
export const FPS_TIERS = [120, 60, 30, 20, 15];
const lowerTier = fps => FPS_TIERS.find(tier => tier < fps - .5);
const upperTier = (fps, max) => [...FPS_TIERS].reverse().find(tier => tier > fps + .5 && tier <= max);

// state.fps (facultatif) : plafond de cadence en vigueur ; limits.fps : celui qu'a demandé l'utilisateur.
export function adaptPerformance(state, fps, target, limits) {
  const slowSamples = fps < target * .75 ? (state.slowSamples || 0) + 1 : 0;
  const fastSamples = fps >= target * .95 ? (state.fastSamples || 0) + 1 : 0;
  const next = { ...state, slowSamples, fastSamples };
  const adaptsFps = state.fps !== undefined && limits.fps !== undefined;
  if (slowSamples >= 2) {
    next.slowSamples = 0;
    // Très en dessous de la cible : la définition baisse deux fois plus vite.
    const step = adaptsFps && fps < target * .5 ? .2 : .1;
    if (state.scale > .35) next.scale = Math.max(.35, Math.round((state.scale - step) * 100) / 100);
    else if (limits.snow && state.particles > 0) next.particles = Math.max(0, state.particles - 40);
    else if (adaptsFps && lowerTier(state.fps)) next.fps = Math.max(15, lowerTier(state.fps));
  } else if (fastSamples >= 6) {
    next.fastSamples = 0;
    if (adaptsFps && state.fps < limits.fps && state.scale >= limits.scale - .15) next.fps = upperTier(state.fps, limits.fps) ?? limits.fps;
    else if (limits.snow && state.particles < limits.particles) next.particles = Math.min(limits.particles, state.particles + 20);
    else if (state.scale < limits.scale) next.scale = Math.min(limits.scale, Math.round((state.scale + .05) * 100) / 100);
  }
  return next;
}
