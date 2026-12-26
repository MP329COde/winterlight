import { tileNoise, fbm, buildPbr } from './textures.js';

// Revêtements de fête (sols et murs), sur le modèle de src/wall-textures.js : motifs raccordables,
// calculés sans aucun fichier.

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap = (n, m) => ((n % m) + m) % m;

function hash2(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// Lame de bois : `across` la traverse (0..1), `along` la parcourt ; renvoie couleur, hauteur, rugosité.
function lath(u, v, across, along, id, tone, seed) {
  const n = fbm(u * 6, v * 6, [6, 6], 4, seed);
  const fibre = tileNoise(u * 200, v * 200, [200, 200], seed + 1);
  const rings = (.5 + .5 * Math.sin((across * 4 + 2.4 * n + along * .7 + id * 9) * Math.PI * 2)) ** 3;
  const groove = 1 - smooth(0, .045, Math.min(across, 1 - across));
  const s = (.78 + .4 * id) * (.9 + .18 * n) * (.94 + .12 * fibre) * (1 - .18 * rings) * (1 - .42 * groove);
  return [...tone.map(c => c * s), .8 - .55 * groove + .04 * fibre, .5 + .12 * fibre + .1 * groove];
}

export const floorGeneratorsC = {
  // Parquet Versailles : un cadre de lames autour d'un entrelacs posé en diagonale.
  versailles(size, { tone = [.55, .37, .22], seed = 71 } = {}) {
    return buildPbr(size, (u, v) => {
      const x = (u * 2) % 1, y = (v * 2) % 1, border = .1;
      const rim = Math.min(x, 1 - x, y, 1 - y);
      if (rim < border) {
        const horizontal = Math.min(y, 1 - y) < Math.min(x, 1 - x);
        const id = hash2(horizontal ? (y < .5 ? 0 : 1) : (x < .5 ? 2 : 3), 0, seed);
        return lath(u, v, rim / border, horizontal ? x : y, id, tone, seed);
      }
      const span = 1 - border * 2, px = (x - border) / span, py = (y - border) / span;
      // Repère tourné de 45° : carrés alternés de trois lames.
      const a = (px + py) * 2, b = (px - py + 1) * 2;
      const i = Math.floor(a), j = Math.floor(b), turned = (i + j) % 2 === 0;
      const t = (turned ? b - j : a - i) * 3, strip = Math.floor(t);
      return lath(u, v, t - strip, turned ? a - i : b - j, hash2(i * 5 + strip, j, seed + 2), tone, seed + 3);
    }, { normalStrength: 1.7 });
  },
  // Parquet à damier : carrés de quatre lames, orientées un coup en long, un coup en travers.
  basketweave(size, { tone = [.62, .43, .26], seed = 73 } = {}) {
    return buildPbr(size, (u, v) => {
      const x = u * 4, y = v * 4, i = Math.floor(x), j = Math.floor(y), turned = (i + j) % 2 === 0;
      const t = (turned ? x - i : y - j) * 4, strip = Math.floor(t);
      return lath(u, v, t - strip, turned ? y - j : x - i, hash2(i * 7 + strip, j, seed), tone, seed + 1);
    }, { normalStrength: 1.7 });
  }
};

// Bandes d'un tartan le long d'un axe : [début, fin, couleur].
const SETT = [[0, .3, null], [.3, .36, [.05, .17, .11]], [.36, .4, null], [.4, .62, [.05, .17, .11]], [.62, .64, [.86, .68, .3]],
  [.64, .72, [.05, .17, .11]], [.72, .86, null], [.86, .875, [.93, .9, .82]], [.875, 1, null]];
const band = t => SETT.find(([, end]) => t < end)?.[2] ?? null;

export const wallGeneratorsC = {
  // Tartan de laine : chaîne et trame croisées, sergé en diagonale.
  tartan(size, { tone = [.45, .06, .07], seed = 81 } = {}) {
    return buildPbr(size, (u, v) => {
      const warp = band((u * 3) % 1) ?? tone, weft = band((v * 3) % 1) ?? tone;
      const twill = wrap(Math.floor(u * 192) + Math.floor(v * 192), 4) < 2;
      const thread = twill ? warp : weft;
      const fuzz = tileNoise(u * 256, v * 256, [256, 256], seed);
      const n = fbm(u * 6, v * 6, [6, 6], 3, seed + 1);
      const s = (.85 + .3 * fuzz) * (.94 + .12 * n);
      return [...thread.map((c, k) => mix(c, (warp[k] + weft[k]) / 2, .55) * s), (twill ? .6 : .45) + .3 * fuzz, .95];
    }, { normalStrength: 1.2 });
  },
  // Papier peint nuit d'hiver : flocons à six branches, tailles et angles variés, semis de points.
  snowflakes(size, { tone = [.1, .17, .3], ink = [.88, .91, .95], seed = 83 } = {}) {
    const cells = 4;
    return buildPbr(size, (u, v) => {
      const row = Math.floor(v * cells), x = u * cells + (row % 2) * .5, column = wrap(Math.floor(x), cells);
      const id = hash2(column, row, seed);
      const cx = x - Math.floor(x) - .5, cy = v * cells - row - .5;
      const radius = .22 + .17 * id, r = Math.hypot(cx, cy) / radius;
      let flake = 0;
      if (r < 1.15) {
        const sector = Math.PI / 3, angle = Math.atan2(cy, cx) + id * 6;
        const a = Math.abs(wrap(angle + sector / 2, sector) - sector / 2);
        const along = r * Math.cos(a), across = r * Math.sin(a);
        if (along < 1) flake = smooth(.075, .03, across);
        // Barbes à 60° de chaque branche.
        for (const [at, length] of [[.45, .3], [.72, .2]]) {
          const dx = along - at, t = dx * .5 + across * .866;
          if (t > 0 && t < length) flake = Math.max(flake, smooth(.065, .025, Math.abs(across * .5 - dx * .866)));
        }
        flake = Math.max(flake, smooth(.17, .1, r));
      }
      const gu = u * 40, gv = v * 40, du = gu - Math.floor(gu) - .5, dv = gv - Math.floor(gv) - .5;
      const dots = hash2(Math.floor(gu), Math.floor(gv), seed + 2) > .965 ? .6 * smooth(.4, .2, Math.hypot(du, dv)) : 0;
      const n = fbm(u * 6, v * 6, [6, 6], 4, seed + 1);
      const fibre = tileNoise(u * 256, v * 256, [256, 256], seed + 3);
      const paint = Math.max(flake, dots);
      const c = tone.map((c0, k) => mix(c0 * (.9 + .2 * n) * (.96 + .08 * fibre), ink[k], paint * .92));
      return [...c, paint * .1 + fibre * .05, .82 - paint * .35];
    }, { normalStrength: .8 });
  },
  // Papier peint forêt : sapins imprimés en quinconce, étages de branches en dents de scie.
  firwallpaper(size, { tone = [.9, .87, .79], ink = [.1, .26, .19], seed = 87 } = {}) {
    return buildPbr(size, (u, v) => {
      const row = Math.floor(v * 3), x = u * 4 + (row % 2) * .5, column = wrap(Math.floor(x), 4);
      const id = hash2(column, row, seed);
      // Les textures sont lues de bas en haut : v croissant monte, la cime est donc en haut du motif.
      const cx = (x - Math.floor(x) - .5) * .75, h = (v * 3 - row - .08) / (.62 + .25 * id);
      let tree = 0;
      if (h > .12 && h < 1) {
        const tier = (h * 4.5) % 1;
        const half = .3 * (1 - h) * (1.35 - .55 * tier) + .008;
        const ragged = (tileNoise(u * 96, v * 96, [96, 96], seed + 2) - .5) * .03;
        tree = smooth(.008, -.008, Math.abs(cx) - half - ragged);
      } else if (h > 0 && h <= .12) tree = smooth(.03, .02, Math.abs(cx));
      const star = smooth(.02, .01, Math.hypot(cx - .22, (v * 3 - row - .78) * .33));
      const n = fbm(u * 8, v * 8, [8, 8], 4, seed + 1);
      const fibre = tileNoise(u * 256, v * 256, [256, 256], seed + 3);
      const c = tone.map((c0, k) => {
        const paper = c0 * (.95 + .08 * n) * (.97 + .05 * fibre);
        const printed = mix(paper, ink[k] * (.8 + .5 * n), tree * .93);
        return mix(printed, [.72, .55, .22][k], star);
      });
      return [...c, tree * .07 + fibre * .04, .84 - tree * .2 - star * .3];
    }, { normalStrength: .8 });
  }
};
