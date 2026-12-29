import { cleave, mineral } from './material-recipes.js';
import { tileNoise, fbm, buildPbr } from './textures.js';
import { hash2 } from './texture-noise.js';

// Générateurs PBR procéduraux pour les sols (lot A), sur le modèle de src/wall-textures.js.
// Chaque motif est tuilable (périodique en u, v ∈ [0, 1[) et renvoie la même structure
// que buildPbr : albédo, hauteur (0-1, joints bas) et rugosité.

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const floorGeneratorsA = {
  // Parquet en chevrons : lames à 45° alternant d'une colonne à l'autre, fil du bois le long de chaque lame.
  herringbone(size, { tone = [.62, .42, .26], seed = 41 } = {}) {
    const columns = 4;
    return buildPbr(size, (u, v) => {
      const x = u * columns, y = v * columns;
      const col = Math.floor(x), fx = x - col;
      const dir = col % 2 === 0 ? 1 : -1;
      // Coordonnée diagonale : constante le long d'une lame, variable d'une lame à l'autre.
      const d = y + dir * fx;
      const lane = Math.floor(d * 2), lf = d * 2 - lane;
      const k = ((lane % 8) + 8) % 8, ci = ((col % columns) + columns) % columns;
      const id = hash2(k, ci, seed);
      const n = fbm(u * 4, v * 4, [4, 4], 3, seed + 1);
      const fibre = tileNoise(u * 256, v * 256, [256, 256], seed + 2);
      // Fil du bois : stries parallèles à la lame, légèrement ondulées.
      const lines = .5 + .5 * Math.sin((lf + .15 * (n - .5)) * Math.PI * 2 * 5);
      // Joints sombres entre lames et entre colonnes de chevrons.
      const joint = 1 - smooth(0, .05, Math.min(lf, 1 - lf));
      const colSeam = 1 - smooth(0, .03, Math.min(fx, 1 - fx));
      const groove = Math.max(joint, colSeam * .8);
      const value = .8 + .3 * id;
      const s = value * (.9 + .1 * lines) * (.96 + .04 * n) * (.97 + .03 * fibre) * (1 - .45 * groove);
      const c = tone.map(x => x * s);
      const height = .8 - .7 * groove + .04 * fibre + .03 * lines;
      const roughness = .55 + .1 * fibre + .08 * groove;
      return [...c, height, roughness];
    }, { normalStrength: 1.6 });
  },

  // Grandes lames de chêne rustique : 4 lames par tuile, nœuds sombres cernés, teinte propre à chaque lame.
  wideplanks(size, { tone = [.6, .42, .26], seed = 42 } = {}) {
    const planks = 4;
    return buildPbr(size, (u, v) => {
      const y = v * planks, row = Math.floor(y), fy = y - row;
      const tint = .85 + .25 * hash2(row, 7, seed);
      const n = fbm(u * 3, v * 24, [3, 24], 4, seed + row);
      const fibre = tileNoise(u * 160, v * 160, [160, 160], seed + 1);
      const grain = fbm(u * 4, v * 48, [4, 48], 3, seed + 2 + row);
      // Nœud : une tache elliptique par lame, à une position propre à la lame, répétée en u.
      const kx = hash2(row, 5, seed), ky = .3 + .4 * hash2(row, 6, seed);
      let du = u - kx; du -= Math.round(du);
      const dy = fy - ky;
      const r = Math.hypot(du * 6, dy * 4);
      const knot = 1 - smooth(.14, .34, r);
      const ring = .5 + .5 * Math.cos(r * 60);
      // Joints entre lames : rainure sombre et biseau bas.
      const seam = Math.min(fy, 1 - fy);
      const groove = 1 - smooth(0, .03, seam);
      // Cernes : ondulent le long de la lame et contournent le nœud.
      const rings = .5 + .5 * Math.sin((fy * 7 + 2.6 * n + 1.2 * Math.exp(-r * r * 3)) * Math.PI * 2);
      const figure = rings ** 3;
      const s = tint * (.9 + .16 * n) * (.94 + .12 * fibre) * (.82 + .36 * grain) * (1 - .2 * figure)
        * (1 - .5 * knot * (.6 + .4 * ring)) * (1 - .4 * groove);
      const c = tone.map(x => x * s);
      const height = .8 - .7 * groove + .05 * grain - .08 * knot + .03 * fibre;
      const roughness = .6 + .1 * fibre + .08 * groove - .05 * knot;
      return [...c, height, roughness];
    }, { normalStrength: 1.8 });
  },

  // Damier de carreaux de marbre noir et blanc : 4×4 carreaux par tuile, veinures, joints fins.
  checker(size, { black = [.07, .07, .08], white = [.9, .9, .88], joint = [.5, .5, .48], seed = 43 } = {}) {
    const cells = 4;
    return buildPbr(size, (u, v) => {
      const x = u * cells, y = v * cells;
      const cx = Math.floor(x), cy = Math.floor(y);
      const fx = x - cx, fy = y - cy;
      const ci = ((cx % cells) + cells) % cells, cj = ((cy % cells) + cells) % cells;
      const isWhite = (ci + cj) % 2 === 0;
      // Joint fin entre carreaux : bord étroit, légèrement creusé.
      const edge = Math.min(Math.min(fx, 1 - fx), Math.min(fy, 1 - fy));
      const groove = 1 - smooth(.0, .025, edge);
      // Veinures de marbre : lignes fines issues d'un bruit périodique, déphasées par carreau.
      const vein = 1 - smooth(0, .04, Math.abs(fbm(u * 6, v * 6, [6, 6], 4, seed) - .5));
      const cloud = fbm(u * 4, v * 4, [4, 4], 4, seed + 1);
      const tileVar = .95 + .05 * hash2(ci, cj, seed);
      const grain = tileNoise(u * 200, v * 200, [200, 200], seed + 2);
      const base = isWhite ? white : black;
      const veined = base.map((c, i) => mix(c, isWhite ? .55 : .3, vein * .25));
      const s = tileVar * (.96 + .04 * cloud) * (.98 + .02 * grain);
      const c = veined.map((x, i) => mix(x, joint[i], groove)).map(x => x * s);
      const height = .85 - .8 * groove + .03 * grain + .02 * cloud;
      const roughness = .22 + .05 * grain + .1 * groove;
      return [...c, height, roughness];
    }, { normalStrength: 1.5 });
  },

  // Tomettes hexagonales en terre cuite : réseau décalé 4×4 (périodique), cellules de Voronoï,
  // joints clairs étroits, faces légèrement bombées et teinte variable par tomette.
  terracotta(size, { tone = [.66, .32, .18], joint = [.78, .74, .68], seed = 44 } = {}) {
    const N = 4;
    return buildPbr(size, (u, v) => {
      let d1 = 9, d2 = 9, id = 0;
      const ci = Math.floor(u * N);
      for (let c = ci - 1; c <= ci + 1; c++) {
        const parity = ((c % 2) + 2) % 2, off = .5 * parity;
        const rc = Math.floor(v * N - off);
        for (let r = rc - 1; r <= rc + 2; r++) {
          const d = Math.hypot(u - c / N, v - (r + off) / N);
          if (d < d1) {
            d2 = d1; d1 = d;
            id = hash2(((c % N) + N) % N, ((r % N) + N) % N, seed);
          } else if (d < d2) d2 = d;
        }
      }
      const gap = d2 - d1;
      const groove = 1 - smooth(0, .035, gap);
      const dome = smooth(0, .12, gap);
      const n = fbm(u * 8, v * 8, [8, 8], 4, seed + 1);
      const grain = tileNoise(u * 200, v * 200, [200, 200], seed + 2);
      const s = (.85 + .25 * id) * (.95 + .05 * n) * (.96 + .04 * grain);
      const body = tone.map(x => x * s);
      const c = body.map((x, i) => mix(x, joint[i] * (.92 + .08 * grain), groove));
      const height = .75 * dome + .03 * grain;
      const roughness = .7 + .08 * grain - .05 * dome;
      return [...c, height, roughness];
    }, { normalStrength: 2 });
  },

  // Dalles d'ardoise rectangulaires en quinconce : gris bleuté, surface clivée à stries fines, arêtes adoucies.
  slate(size, { tone = [.36, .4, .46], seed = 45 } = {}) {
    const cols = 3, rows = 4;
    return buildPbr(size, (u, v) => {
      const y = v * rows, row = Math.floor(y), fy = y - row;
      const x = u * cols + (row % 2) * .5;
      const col = Math.floor(x), fx = x - col;
      const id = hash2(((col % cols) + cols) % cols, row, seed);
      // Distance au joint en coordonnées de surface (les dalles sont plus larges que hautes).
      const edge = Math.min(Math.min(fx, 1 - fx) / cols, Math.min(fy, 1 - fy) / rows);
      const groove = 1 - smooth(0, .015, edge);
      const bevel = smooth(0, .03, edge);
      const n = fbm(u * 6, v * 8, [6, 8], 4, seed + 1);
      // Clivage : stries fines et écailles légères, présentes sur chaque dalle.
      const cleft = tileNoise(u * 96, v * 96, [96, 96], seed + 2);
      const fleck = tileNoise(u * 300, v * 300, [300, 300], seed + 3);
      const strata = cleave(u + id * 3, v + id * 7, seed + 4), grit = mineral(u + id, v, seed + 6), slab = 1 + .34 * grit.pit / grit.shade;
      const tint = .85 + .3 * id;
      const s = tint * (.85 + .15 * n) * (.9 + .1 * cleft) * (.94 + .06 * fleck) * (.78 + .44 * strata) * grit.shade * slab;
      const body = tone.map(x => x * s);
      const joint = body.map(x => x * .45);
      const c = body.map((x, i) => mix(x, joint[i], groove));
      const height = bevel * (.45 + .06 * cleft + .55 * strata + .1 * n) + .02 * fleck + (grit.relief + .08 * grit.pit) * .5;
      const roughness = .6 + .1 * cleft - .05 * bevel + .1 * groove;
      return [...c, height, roughness];
    }, { normalStrength: 2.4 });
  },
};
