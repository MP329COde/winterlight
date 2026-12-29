import { mineral, pocks } from './material-recipes.js';
import { tileNoise, fbm, buildPbr } from './textures.js';
import { hash2 } from './texture-noise.js';

// Générateurs PBR procéduraux pour les sols (second lot), sur le modèle de src/wall-textures.js.
// Chaque motif est tuilable (périodique en u, v ∈ [0, 1[) et renvoie la même structure
// que buildPbr : albédo, hauteur (0-1, joints bas) et rugosité.

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const floorGeneratorsB = {
  // Dallage en pierre calcaire de tailles variées (opus romain) : rangées de dalles à largeurs
  // permutées selon la rangée, joints fins, petites variations de teinte et veinules.
  flagstone(size, { tone = [.8, .74, .62], seed = 41 } = {}) {
    const rows = 5, widths = [.42, .23, .35];
    return buildPbr(size, (u, v) => {
      const y = v * rows, row = Math.floor(y), fy = y - row;
      const shift = hash2(row, 1, seed);
      const first = Math.floor(hash2(row, 0, seed) * 3);
      const x = (u + shift) % 1;
      // Rangée : dalles de largeurs w0, w1, w2 décalées de « first » ; on trouve la dalle qui contient x.
      let start = 0, cell = 0, w = widths[first];
      for (let k = 0; k < 3; k++) {
        const wk = widths[(first + k) % 3];
        if (x < start + wk) { cell = k; w = wk; break; }
        start += wk;
      }
      const fx = x - start;
      const id = hash2(row, cell + 2, seed);
      const edge = Math.min(Math.min(fx, w - fx), Math.min(fy, 1 - fy) * 1.6);
      const joint = smooth(.006, .016, edge);
      const bevel = smooth(.004, .04, edge);
      // Teinte par dalle (±8 %), faible variation douce, grain fin et rares fossiles sombres.
      const cloud = fbm(u * 6, v * 6, [6, 6], 4, seed + 1);
      const grain = fbm(u * 240, v * 240, [240, 240], 3, seed + 3);
      const grit = mineral(u + id, v, seed + 4);
      const tint = 1 + .08 * (2 * id - 1);
      const stone = tone.map((c, i) => c * tint * (.97 + .04 * cloud) * (.96 + .08 * grain) * grit.shade);
      const jointColor = [.36, .35, .33].map(c => c * (.85 + .2 * grain));
      const c = stone.map((x, i) => mix(jointColor[i], x, joint));
      const height = joint * (.35 + .6 * bevel) + .03 * grain + .02 * cloud;
      const roughness = mix(.9, .72 + .08 * grain + .05 * id, joint);
      return [...c, height, roughness];
    }, { normalStrength: 2 });
  },

  // Grandes dalles de marbre blanc veiné : 2 × 2 dalles par tuile, veines grises sinueuses
  // (sinus déformé par un fbm périodique), joints fins entre dalles.
  marble(size, { tone = [.93, .92, .9], ground = tone, vein = [.34, .35, .38], seed = 42, joints = true } = {}) {
    return buildPbr(size, (u, v) => {
      const slabX = (u * 2) % 1, slabY = (v * 2) % 1;
      const edge = Math.min(Math.min(slabX, 1 - slabX), Math.min(slabY, 1 - slabY));
      const joint = joints ? smooth(.004, .012, edge) : 1;
      // Domain warping périodique : deux familles de veines (épaisse et fine) sur phases déformées.
      const warpA = fbm(u * 2, v * 2, [2, 2], 5, seed) - .5;
      const warpB = fbm(u * 2, v * 2, [2, 2], 4, seed + 1) - .5;
      const a = 2 * Math.PI * (3 * u + v + 1.4 * warpA);
      const b = 2 * Math.PI * (u - 4 * v + 1.2 * warpB);
      const thick = .03 + .06 * fbm(u * 4, v * 4, [4, 4], 3, seed + 3);
      const main = 1 - smooth(0, thick, Math.abs(Math.sin(a)));
      const fine = .6 * (1 - smooth(0, .012, Math.abs(Math.sin(b))));
      // Intensité variable le long de la veine ; quelques veines légèrement dorées.
      const along = .35 + .65 * fbm(u * 3, v * 3, [3, 3], 3, seed + 4);
      // Halo autour des grosses veines et voiles diffus, qui donnent sa profondeur à la pierre.
      const halo = (1 - smooth(0, thick * 6, Math.abs(Math.sin(a)))) * fbm(u * 9, v * 9, [9, 9], 4, seed + 7);
      const veil = smooth(.5, .78, fbm(u * 3 + warpB * 2, v * 3 + warpA * 2, [3, 3], 5, seed + 8));
      const veinAmt = Math.min(1, (main * 1.5 + fine) * along + halo * .5 + veil * .28);
      const cloud = fbm(u * 4, v * 4, [4, 4], 4, seed + 1);
      const gold = smooth(.55, .8, fbm(u * 5, v * 5, [5, 5], 2, seed + 6));
      const grain = tileNoise(u * 200, v * 200, [200, 200], seed + 2);
      const slabTone = .97 + .03 * cloud;
      const veinCol = vein.map((c, i) => mix(c, [.78, .62, .36][i], gold));
      const veined = ground.map((c, i) => mix(c * (slabTone - .09 * cloud * cloud), veinCol[i] * (.9 + .1 * grain), veinAmt * .92));
      const jointColor = [.62, .62, .63];
      const c = veined.map((x, i) => mix(jointColor[i], x, joint) * (.98 + .02 * grain));
      const height = joint * (.7 + .2 * cloud) + .02 * grain;
      const roughness = mix(.6, .14 + .04 * grain + .03 * cloud, joint);
      return [...c, height, roughness];
    }, { normalStrength: 1.2 });
  },

  // Béton ciré : nuages subtils de ton, grain très fin, quasiment plat (très peu de relief).
  concrete(size, { tone = [.56, .55, .53], seed = 43 } = {}) {
    return buildPbr(size, (u, v) => {
      const clouds = fbm(u * 3, v * 3, [3, 3], 5, seed);
      const mottle = fbm(u * 8, v * 8, [8, 8], 3, seed + 1);
      const grain = tileNoise(u * 240, v * 240, [240, 240], seed + 2);
      const trowel = fbm(u * 5, v * 2, [5, 2], 3, seed + 3);
      // Bulles de coulage et retraits : quelques pores ronds et de rares fissures capillaires.
      const grit = mineral(u, v, seed + 4), pore = pocks(u, v, 40, .22, seed + 5) * smooth(.4, .7, mottle);
      const s = (.94 + .22 * (clouds - .5)) * (.97 + .09 * (mottle - .5)) * (.97 + .06 * grain) * (1 - .3 * pore) * (1 - .25 * grit.crack);
      const c = tone.map((x, i) => x * s * (1 + .02 * (i === 0 ? 1 : -1) * (trowel - .5)));
      const height = .04 * clouds + .02 * mottle + .015 * grain + .01 * trowel - .1 * pore - .05 * grit.crack;
      const roughness = .4 + .05 * (mottle - .5) + .03 * grain - .02 * trowel;
      return [...c, height, roughness];
    }, { normalStrength: 1.2 });
  },

  // Moquette en laine : grain fin de boucles, légères variations de teinte, rugosité très élevée.
  carpet(size, { tone = [.42, .36, .3], seed = 44 } = {}) {
    return buildPbr(size, (u, v) => {
      const n = fbm(u * 4, v * 4, [4, 4], 3, seed);
      const loop = tileNoise(u * 384, v * 384, [384, 384], seed + 1);
      const fibre = tileNoise(u * 640, v * 640, [640, 640], seed + 2);
      const weave = Math.abs(Math.sin(Math.PI * 2 * 96 * u)) * Math.abs(Math.sin(Math.PI * 2 * 96 * v));
      const s = (.86 + .14 * n) * (.9 + .1 * loop) * (.94 + .06 * fibre) * (.96 + .04 * weave);
      const c = tone.map(x => x * s);
      const height = .25 * loop + .15 * fibre + .1 * weave - .05 * (1 - n);
      const roughness = .95 - .03 * loop + .02 * (1 - fibre);
      return [...c, height, roughness];
    }, { normalStrength: 1.5 });
  },

  // Carreaux de ciment : 4 × 4 par tuile, rosace à huit pétales (deux couleurs) sur fond clair,
  // joints fins entre carreaux et filet d'angle.
  cementtile(size, { bg = [.9, .87, .78], petal = [.2, .34, .5], core = [.7, .3, .22], seed = 45 } = {}) {
    const cells = 4;
    return buildPbr(size, (u, v) => {
      const x = u * cells, y = v * cells;
      const cx = Math.floor(x), cy = Math.floor(y);
      const lu = x - cx - .5, lv = y - cy - .5;
      const edge = .5 - Math.max(Math.abs(lu), Math.abs(lv));
      const joint = smooth(.01, .03, edge);
      const r = Math.hypot(lu, lv), angle = Math.atan2(lv, lu);
      // Pétales : rayon modulé par cos(8θ) ; cœur circulaire et anneau fin autour.
      const petalR = .27 + .1 * Math.cos(8 * angle) * (.5 + .5 * smooth(.1, .3, r));
      const inPetal = smooth(.012, -.012, r - petalR);
      const inCore = smooth(.012, -.012, r - .08);
      const ring = smooth(.012, .0, Math.abs(r - .4)) * .5;
      const corner = smooth(.03, .0, Math.abs(Math.abs(lu) - .42) + Math.abs(Math.abs(lv) - .42)) * .4;
      const id = hash2(cx, cy, seed);
      const n = fbm(u * 8, v * 8, [8, 8], 3, seed + 1);
      const grain = tileNoise(u * 200, v * 200, [200, 200], seed + 2);
      const s = (.95 + .05 * n) * (.97 + .03 * grain) * (.98 + .04 * id);
      const base = bg.map(c => c * s);
      const motif = petal.map((c, i) => mix(base[i], c * s, inPetal * .9));
      const centre = core.map((c, i) => mix(motif[i], c * s, inCore));
      const c = centre.map((x, i) => mix(base[i] * .75, mix(x, base[i] * .75, ring + corner), joint));
      const height = joint * (.25 + .3 * (inPetal + inCore)) + .02 * grain + .01 * n;
      const roughness = mix(.9, .45 + .08 * grain + .04 * n, joint);
      return [...c, height, roughness];
    }, { normalStrength: 1.2 });
  },

  // Lames de bois peintes en blanc : planches de 1 m, peinture écaillée par endroits, joints sombres.
  paintedboards(size, { tone = [.9, .89, .85], wood = [.5, .38, .26], seed = 46 } = {}) {
    const boards = 6;
    return buildPbr(size, (u, v) => {
      const y = v * boards, row = Math.floor(y), fy = y - row;
      const shift = hash2(row, 2, seed);
      const x = (u + shift) % 1;
      // Joints entre lames (longitudinaux) et joints de bout, décalés d'une lame à l'autre.
      const seam = Math.min(fy, 1 - fy);
      const endSeam = 1 - smooth(0, .02, Math.min(x, 1 - x));
      const groove = Math.max(1 - smooth(0, .02, seam), endSeam * .8);
      const n = fbm(u * 3, v * 12, [3, 12], 4, seed + row);
      const grain = tileNoise(u * 160, v * 6, [160, 6], seed + 1);
      // Écaillures : taches rares où la peinture est partie et laisse voir le bois.
      const chip = smooth(.72, .8, fbm(u * 14, v * 28, [14, 28], 3, seed + 2) + .03 * (grain - .5));
      const board = .97 + .03 * hash2(row, 4, seed);
      const s = board * (.97 + .03 * n) * (.98 + .02 * grain) * (1 - .3 * groove);
      const paint = tone.map(c => c * s);
      const bare = wood.map(c => c * (.9 + .2 * n) * (.94 + .06 * grain));
      const surface = paint.map((c, i) => mix(c, bare[i], chip * .9));
      const c = surface.map(x => mix(x, x * .42, groove));
      const height = .6 - .5 * groove + .03 * grain - .02 * chip;
      const roughness = .5 + .08 * grain + .1 * chip + .08 * groove;
      return [...c, height, roughness];
    }, { normalStrength: 1.4 });
  },

  // Mosaïque de smalt : petits tesselles irrégulières (cellules de Voronoï) de bleus, verts et ocres sur fond sombre.
  mosaic(size, { palette = [[.2, .42, .55], [.12, .5, .45], [.7, .55, .25], [.78, .75, .66]], joint = [.12, .11, .1], seed = 47 } = {}) {
    const N = 8;
    return buildPbr(size, (u, v) => {
      let d1 = 9, d2 = 9, id = 0;
      const ci = Math.floor(u * N), cj = Math.floor(v * N);
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
        const px = i + .15 + .7 * hash2(((i % N) + N) % N, ((j % N) + N) % N, seed);
        const py = j + .15 + .7 * hash2(((i % N) + N) % N, ((j % N) + N) % N, seed + 9);
        const d = Math.hypot(u * N - px, v * N - py);
        if (d < d1) { d2 = d1; d1 = d; id = hash2(((i % N) + N) % N, ((j % N) + N) % N, seed + 3); }
        else if (d < d2) d2 = d;
      }
      const gap = d2 - d1;
      const groove = 1 - smooth(0, .12, gap);
      const tessera = palette[Math.floor(id * palette.length) % palette.length];
      const grain = tileNoise(u * 200, v * 200, [200, 200], seed + 1);
      const shade = .85 + .25 * id;
      const c = tessera.map((x, i) => mix(x * shade * (.97 + .03 * grain), joint[i], groove));
      const height = .6 * smooth(0, .3, gap) + .02 * grain;
      const roughness = .3 + .1 * grain + .3 * groove;
      return [...c, height, roughness];
    }, { normalStrength: 2 });
  },

  // Galets de rivière : pierres ovales serrées, dômes lisses et teintes gris-beige, joints sombres étroits.
  pebble(size, { tone = [.55, .5, .44], seed = 48 } = {}) {
    const N = 6;
    return buildPbr(size, (u, v) => {
      let d1 = 9, d2 = 9, id = 0;
      const ci = Math.floor(u * N), cj = Math.floor(v * N);
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
        const px = i + .2 + .6 * hash2(((i % N) + N) % N, ((j % N) + N) % N, seed);
        const py = j + .2 + .6 * hash2(((i % N) + N) % N, ((j % N) + N) % N, seed + 7);
        // Distance elliptique : galets légèrement allongés selon une direction propre à chacun.
        const dx = u * N - px, dy = v * N - py;
        const d = Math.hypot(dx * (1 + .3 * hash2(i, j, seed + 2)), dy);
        if (d < d1) { d2 = d1; d1 = d; id = hash2(((i % N) + N) % N, ((j % N) + N) % N, seed + 4); }
        else if (d < d2) d2 = d;
      }
      const gap = d2 - d1;
      // Galet rond : le bord s'arrondit à la fois vers ses voisins et loin de son centre.
      const round = Math.sqrt(Math.max(0, 1 - (d1 / .74) ** 2));
      const joint = smooth(0, .09, gap) * smooth(.04, .2, round);
      const dome = Math.sqrt(smooth(0, .7, gap)) * (.35 + .65 * round);
      const n = fbm(u * 8, v * 8, [8, 8], 4, seed + 1);
      const grain = tileNoise(u * 200, v * 200, [200, 200], seed + 5);
      const s = (.8 + .4 * id) * (.94 + .06 * n) * (.96 + .04 * grain);
      const body = tone.map(c => c * s);
      const c = body.map(x => x * (.82 + .18 * dome) * (.9 + .2 * n)).map((x, i) => mix(x * .45, x, joint));
      const height = dome * .9 + .02 * grain;
      const roughness = .45 + .1 * grain - .1 * dome;
      return [...c, height, roughness];
    }, { normalStrength: 2.4 });
  },

  // Moquette bouclée : petites boucles de laine serrées, posées en désordre (cellules bruitées), creux ombrés.
  boucle(size, { tone = [.5, .46, .42], seed = 49 } = {}) {
    const cells = 34, wrap = n => ((n % cells) + cells) % cells;
    return buildPbr(size, (u, v) => {
      const x = u * cells, y = v * cells, ci = Math.floor(x), cj = Math.floor(y);
      let best = 9, id = 0;
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
        const d = Math.hypot(x - i - hash2(wrap(i), wrap(j), seed), y - j - hash2(wrap(i), wrap(j), seed + 7));
        if (d < best) { best = d; id = hash2(wrap(i), wrap(j), seed + 3); }
      }
      const loop = Math.sqrt(Math.max(0, 1 - (best / .78) ** 2));
      const n = fbm(u * 3, v * 3, [3, 3], 3, seed);
      const fibre = tileNoise(u * 384, v * 384, [384, 384], seed + 1);
      const s = (.86 + .26 * n) * (.86 + .2 * id) * (.66 + .34 * loop) * (.9 + .2 * fibre);
      return [...tone.map(c => c * s), loop * (.7 + .3 * id) + .15 * fibre, .97 - .04 * loop];
    }, { normalStrength: 2.4 });
  },
};
