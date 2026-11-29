export function adaptPerformance(state, fps, target, limits) {
  const slowSamples = fps < target * .75 ? (state.slowSamples || 0) + 1 : 0;
  const fastSamples = fps >= target * .95 ? (state.fastSamples || 0) + 1 : 0;
  const next = { ...state, slowSamples, fastSamples };
  if (slowSamples >= 2) {
    next.slowSamples = 0;
    if (state.scale > .35) next.scale = Math.max(.35, Math.round((state.scale - .1) * 100) / 100);
    else if (limits.snow && state.particles > 0) next.particles = Math.max(0, state.particles - 40);
  } else if (fastSamples >= 6) {
    next.fastSamples = 0;
    if (limits.snow && state.particles < limits.particles) next.particles = Math.min(limits.particles, state.particles + 20);
    else if (state.scale < limits.scale) next.scale = Math.min(limits.scale, Math.round((state.scale + .05) * 100) / 100);
  }
  return next;
}
