import { cleanProgram, defaultProgram, programLevel } from './blink-program.js';

// Programme composé par l'utilisateur, pour le rythme « program » des guirlandes de la scène.
let sceneProgram = null;
export function setLightProgram(program) { sceneProgram = cleanProgram(program) ?? null; }

export function lightLevel(time, mode = 'steady', index = 0) {
  if (mode === 'program') return Math.min(1, programLevel(sceneProgram ?? (sceneProgram = defaultProgram()), time, index) / 1.4);
  if (mode === 'twinkle') return .82 + .18 * (.5 + .5 * Math.sin(time * (1.1 + index % 7 * .13) + index * 1.7));
  if (mode === 'breathe') return .68 + .32 * (.5 + .5 * Math.sin(time * .8));
  if (mode === 'chase') return .3 + .7 * Math.pow(.5 + .5 * Math.sin(index * .5 - time * 1.8), 3);
  return 1;
}

// Bruit de valeur 1D lissé (quintique), déterministe : continu, sans périodicité audible ni visible.
function hash1(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
export function smoothNoise(t) {
  const i = Math.floor(t), f = t - i, u = f * f * f * (f * (f * 6 - 15) + 10);
  return (hash1(i) * (1 - u) + hash1(i + 1) * u) * 2 - 1;
}

// Respiration du feu : une houle lente, des bouffées et un frémissement rapide, comme une
// vraie flambée (et non une somme de sinus réguliers). Bornée à ±9,5 %.
export function firePulse(time) {
  return 1 + .05 * smoothNoise(time * 1.3) + .03 * smoothNoise(time * 3.9 + 17) + .015 * smoothNoise(time * 8.7 + 41);
}
