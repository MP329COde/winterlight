export function lightLevel(time, mode = 'steady', index = 0) {
  if (mode === 'twinkle') return .82 + .18 * (.5 + .5 * Math.sin(time * (1.1 + index % 7 * .13) + index * 1.7));
  if (mode === 'breathe') return .68 + .32 * (.5 + .5 * Math.sin(time * .8));
  if (mode === 'chase') return .3 + .7 * Math.pow(.5 + .5 * Math.sin(index * .5 - time * 1.8), 3);
  return 1;
}

export function firePulse(time) {
  return 1 + .045 * Math.sin(time * 3.7) + .028 * Math.sin(time * 7.13 + 1.3) + .017 * Math.sin(time * 11.71 + 2.1);
}
