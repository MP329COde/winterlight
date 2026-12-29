// Revêtements ajoutés par le moteur de textures : sols (hexagon, terrazzo, cork) et murs (zellige, shingles, corduroy).
import { buildPbr, fbm, tileNoise } from './textures.js';
import { hash2, mix, smooth, voronoi } from './texture-noise.js';
import { mineral, pocks, timber } from './material-recipes.js';

const wrap = (i, n) => ((i % n) + n) % n;
const scale = (tone, s) => [tone[0] * s, tone[1] * s, tone[2] * s];
const blend = (a, b, t) => a.map((x, i) => mix(x, b[i], t));

export const newGenerators = {
  // Tomettes hexagonales : terre cuite nuancée, joints creux, arêtes émoussées.
  hexagon(size, { tone = [.66, .34, .23], mortar = [.72, .68, .6], seed = 81 } = {}) {
    const columns = 5, rows = 6;
    return buildPbr(size, (u, v) => {
      // Centre le plus proche d'un réseau en quinconce : la distance au deuxième donne l'arête.
      const x = u * columns, y = v * rows, warp = fbm(u * 20, v * 20, [20, 20], 3, seed) - .5;
      let first = 9, second = 9, id = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const row = Math.floor(y) + j, column = Math.floor(x - (wrap(row, 2) ? .5 : 0)) + i;
        const dx = x - (column + .5 + (wrap(row, 2) ? .5 : 0)), dy = (y - (row + .5)) * .866;
        const d = Math.hypot(dx, dy);
        if (d < first) { second = first; first = d; id = hash2(wrap(column, columns), wrap(row, rows), seed + 1); } else if (d < second) second = d;
      }
      const edge = (second - first) + warp * .03, tile = smooth(.03, .06, edge), bevel = smooth(.03, .16, edge);
      const grit = mineral(u + id, v, seed + 2), flame = fbm(u * 6 + id * 7, v * 6, [6, 6], 3, seed + 3);
      const clay = scale(tone, (.8 + .36 * id) * (.85 + .3 * flame) * grit.shade);
      const sand = tileNoise(u * 180, v * 180, [180, 180], seed + 4);
      return [...blend(scale(mortar, .85 + .3 * sand), clay, tile), bevel * .5 + grit.relief * tile + sand * .03, mix(.95, .62 + .15 * flame, tile)];
    }, { normalStrength: 2.4 });
  },
  // Terrazzo : éclats de marbre de trois tailles noyés dans un liant clair, poli.
  terrazzo(size, { tone = [.85, .82, .76], seed = 82 } = {}) {
    const chips = [[.42, .42, .44], [.62, .38, .28], [.9, .88, .84], [.3, .36, .34], [.72, .6, .42]];
    const layers = [[9, .55], [21, .5], [52, .4]];
    return buildPbr(size, (u, v) => {
      let color = scale(tone, .97 + .06 * tileNoise(u * 200, v * 200, [200, 200], seed));
      layers.forEach(([cells, rate], k) => {
        const warp = fbm(u * cells * 2, v * cells * 2, [cells * 2, cells * 2], 2, seed + k) - .5;
        const cell = voronoi(u * cells + warp * .9, v * cells + warp * .9, [cells, cells], seed + 5 + k);
        if (cell.id < rate) color = blend(color, chips[Math.floor(cell.id / rate * chips.length)], smooth(.1, .16, cell.edge));
      });
      return [...color, .5, .16 + .05 * fbm(u * 8, v * 8, [8, 8], 3, seed + 9)];
    }, { normalStrength: .4 });
  },
  // Liège : granules agglomérés de teintes chaudes, petits vides sombres.
  cork(size, { tone = [.68, .48, .3], seed = 83 } = {}) {
    return buildPbr(size, (u, v) => {
      const warp = fbm(u * 40, v * 40, [40, 40], 3, seed) - .5;
      const big = voronoi(u * 22 + warp, v * 22 + warp, [22, 22], seed + 1), small = voronoi(u * 57 + warp, v * 57 - warp, [57, 57], seed + 2);
      const hole = pocks(u, v, 34, .14, seed + 3);
      const s = (.72 + .42 * big.id) * (.86 + .28 * small.id) * (1 - .35 * (1 - smooth(.02, .12, small.edge))) * (1 - .6 * hole);
      return [...scale(tone, s), big.id * .12 + small.id * .1 - hole * .3, .78 + .12 * small.id];
    }, { normalStrength: 1.4 });
  },
  // Zellige : carreaux d'argile émaillée posés à la main, teintes changeantes, surface ondulée et brillante.
  zellige(size, { tone = [.16, .45, .42], seed = 84 } = {}) {
    const count = 8;
    return buildPbr(size, (u, v) => {
      const warp = fbm(u * 24, v * 24, [24, 24], 3, seed) - .5;
      const x = u * count, y = v * count, column = Math.floor(x), row = Math.floor(y), fx = x - column, fy = y - row;
      const id = hash2(wrap(column, count), wrap(row, count), seed + 1), id2 = hash2(wrap(column, count), wrap(row, count), seed + 2);
      const edge = Math.min(fx, 1 - fx, fy, 1 - fy) + warp * .05, tile = smooth(.025, .045, edge), lip = smooth(.025, .12, edge);
      const glaze = fbm(u * 10 + id * 9, v * 10, [10, 10], 4, seed + 3);
      const enamel = scale(tone, (.62 + .7 * id) * (.8 + .4 * glaze));
      const wave = (fbm(u * 14 + id2 * 5, v * 14, [14, 14], 2, seed + 4) - .5) * .3 + (fx - .5) * (id - .5) * .35 + (fy - .5) * (id2 - .5) * .35;
      return [...blend([.7, .66, .58], enamel, tile), lip * (.5 + wave), mix(.9, .06 + .1 * glaze, tile)];
    }, { normalStrength: 2.2 });
  },
  // Bardeaux de cèdre : rangs à recouvrement, largeurs inégales, pied plus épais et plus gris.
  shingles(size, { tone = [.56, .34, .2], seed = 85 } = {}) {
    const rows = 6, columns = 7;
    return buildPbr(size, (u, v) => {
      const y = v * rows, row = wrap(Math.floor(y), rows), fy = y - Math.floor(y);
      const x = u * columns + hash2(row, 1, seed) * columns;
      // Frontières décalées au hasard : des bardeaux de largeurs différentes.
      let column = Math.floor(x);
      const bound = i => i + (hash2(wrap(i, columns), row, seed + 2) - .5) * .6;
      if (x < bound(column)) column--; else if (x >= bound(column + 1)) column++;
      const gap = smooth(.012, .03, Math.min(x - bound(column), bound(column + 1) - x));
      const id = hash2(wrap(column, columns), row, seed + 3);
      const grain = timber(v, u * columns - Math.floor(u * columns), seed + 4 + row);
      // Ombre portée du rang du dessus, en haut de chaque bardeau.
      const shadow = 1 - .5 * smooth(.8, 1, fy), weather = smooth(.5, 0, fy) * id;
      const wood = blend(tone, [.5, .46, .42], weather * .7);
      return [...scale(wood, (.75 + .45 * id) * grain.shade * shadow * mix(.35, 1, gap)), (1 - fy) * .6 * gap + grain.relief * .6, .82 - .1 * weather];
    }, { normalStrength: 3 });
  },
  // Velours côtelé : côtes bombées au poil couché, sillons profonds.
  corduroy(size, { tone = [.42, .26, .16], seed = 86 } = {}) {
    const ribs = 40;
    return buildPbr(size, (u, v) => {
      const warp = (fbm(u * 4, v * 4, [4, 4], 3, seed) - .5) * .25;
      const fx = (u * ribs + warp) - Math.floor(u * ribs + warp), round = Math.sin(Math.PI * fx) ** .6;
      const pile = tileNoise(u * 240, v * 90, [240, 90], seed + 1), sheen = fbm(u * 3, v * 5, [3, 5], 4, seed + 2);
      return [...scale(tone, (.45 + .6 * round) * (.85 + .3 * pile) * (.82 + .36 * sheen)), round * .7 + pile * .12, .93 - .12 * round * sheen];
    }, { normalStrength: 2.6 });
  }
};
