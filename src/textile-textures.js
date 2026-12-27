// Matières à teindre : laines, étoffes, cuir, marbre, givre. Motifs gris clair, raccordables, calculés sur
// l'appareil : la couleur choisie pour l'objet les teint. Module pur (branché sur textures.js).

const TAU = Math.PI * 2;
const gray = (value, height, roughness) => [value, value, value, height, roughness];

// tools : { buildPbr, fbm, tileNoise } de textures.js.
export function textileGenerators({ buildPbr, fbm, tileNoise }) {
  return {
    // Jersey : colonnes de mailles en V, fil torsadé et duvet.
    knit: (size, { seed = 41 } = {}) => buildPbr(size, (u, v) => {
      const column = (u * 12) % 1, side = Math.abs(column - .5);
      const stitch = Math.abs(Math.sin((v * 16 + side * 1.2) * Math.PI)) ** .6 * Math.sin(Math.min(1, side * 2.1) * Math.PI);
      const fuzz = fbm(u * 64, v * 64, [64, 64], 3, seed);
      return gray(.56 + .34 * stitch + .12 * (fuzz - .5), stitch * .8 + fuzz * .12, .9 + .08 * fuzz);
    }, { normalStrength: 2.4 }),
    // Laine bouclée : boucles rondes serrées, creux sombres entre elles.
    curlywool: (size, { seed = 43 } = {}) => buildPbr(size, (u, v) => {
      const loop = Math.abs(tileNoise(u * 24, v * 24, [24, 24], seed) - tileNoise(u * 31, v * 31, [31, 31], seed + 1));
      const fuzz = tileNoise(u * 96, v * 96, [96, 96], seed + 2);
      const h = Math.min(1, loop * 1.8) * .75 + fuzz * .25;
      return gray(.6 + .36 * h, h, .93 + .06 * fuzz);
    }, { normalStrength: 3 }),
    felt: (size, { seed = 47 } = {}) => buildPbr(size, (u, v) => {
      const mat = fbm(u * 18, v * 18, [18, 18], 4, seed), hair = tileNoise(u * 128, v * 40, [128, 40], seed + 1);
      return gray(.74 + .2 * (mat - .5) + .1 * (hair - .5), mat * .25 + hair * .12, .97);
    }, { normalStrength: 1 }),
    // Tartan : bandes croisées de trois largeurs sur un sergé en diagonale.
    plaid: (size, { seed = 53 } = {}) => buildPbr(size, (u, v) => {
      const band = t => { const p = (t * 2) % 1; return p < .3 ? .42 : p < .36 ? 1 : p < .5 ? .7 : p < .53 ? .3 : .86; };
      const twill = Math.sin((u + v) * 64 * TAU), fibre = fbm(u * 64, v * 64, [64, 64], 3, seed);
      const value = (twill > 0 ? band(u) * .65 + band(v) * .35 : band(v) * .65 + band(u) * .35) * (.94 + .12 * fibre);
      return gray(Math.min(1, value), .5 + .2 * twill + .1 * fibre, .9);
    }, { normalStrength: .9 }),
    // Velours : poil ras, moirures larges là où il se couche.
    velour: (size, { seed = 59 } = {}) => buildPbr(size, (u, v) => {
      const lay = fbm(u * 3, v * 3, [3, 3], 4, seed), pile = tileNoise(u * 160, v * 160, [160, 160], seed + 1);
      return gray(.66 + .4 * (lay - .5) + .08 * (pile - .5), pile * .2, .72 + .2 * lay);
    }, { normalStrength: .7 }),
    leather: (size, { seed = 61 } = {}) => buildPbr(size, (u, v) => {
      const crease = Math.min(1, Math.abs(tileNoise(u * 20, v * 20, [20, 20], seed) - .5) * 4);
      const pore = tileNoise(u * 90, v * 90, [90, 90], seed + 1), patina = fbm(u * 4, v * 4, [4, 4], 3, seed + 2);
      return gray(.66 + .14 * crease + .24 * (patina - .5), crease * .5 + pore * .15, .42 + .2 * (1 - crease));
    }, { normalStrength: 1.6 }),
    veinedstone: (size, { seed = 67 } = {}) => buildPbr(size, (u, v) => {
      const warp = fbm(u * 4, v * 4, [4, 4], 5, seed);
      const vein = 1 - Math.min(1, Math.abs(Math.sin((u + v + warp * 1.6) * TAU)) * 3.5);
      const cloud = fbm(u * 6, v * 6, [6, 6], 4, seed + 1);
      return gray(.9 - .45 * vein * cloud - .12 * (cloud - .5), .5 - .35 * vein + .15 * cloud, .16 + .12 * vein);
    }, { normalStrength: .6 }),
    // Givre : cristaux en aiguilles, brillants, sur un voile irrégulier.
    frost: (size, { seed = 71 } = {}) => buildPbr(size, (u, v) => {
      const needle = (columns, rows, s) => 1 - Math.min(1, Math.abs(tileNoise(u * columns, v * rows, [columns, rows], s) - .5) * 7);
      const crystals = Math.max(needle(14, 56, seed), needle(56, 14, seed + 1));
      const veil = fbm(u * 5, v * 5, [5, 5], 4, seed + 2);
      return gray(Math.min(1, .74 + .2 * crystals * veil + .14 * (veil - .5)), crystals * .5 + veil * .3, .45 - .3 * crystals);
    }, { normalStrength: 1.8 })
  };
}
