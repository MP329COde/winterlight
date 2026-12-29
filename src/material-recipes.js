// Recettes de matières : la description d'une matière (motif, relief, usure, taille réelle), indépendante de
// l'usage. La même recette sert à l'application (textures.js) et aux pièces exportées (finishes.js).
// Module pur : ni DOM ni three.js.
import { fbm, hash2, mix, smooth, tileNoise, voronoi } from './texture-noise.js';

export const LEATHER = {
  size: .25, // largeur couverte par une répétition (m)
  // Grains en fonction de la résolution : au moins 8 px par grain, sinon le relief scintille.
  cells: pixels => Math.max(16, Math.min(64, Math.round(pixels / 8))),
  // Force des normales qui garde la même pente quelle que soit la finesse du grain.
  normal: cells => 22 / cells,
  // Cuir pleine fleur : grains bombés irréguliers, sillons entre eux, pores, plis d'usage et patine.
  sample(u, v, cells, seed = 61) {
    // Bords des grains tordus à deux échelles : sans cela, le découpage en cellules se lit comme une mosaïque.
    const fine = Math.round(cells * .5);
    const wx = (tileNoise(u * 9, v * 9, [9, 9], seed + 4) - .5) * .9 + (tileNoise(u * fine, v * fine, [fine, fine], seed + 10) - .5) * .7;
    const wy = (tileNoise(u * 9, v * 9, [9, 9], seed + 5) - .5) * .9 + (tileNoise(u * fine, v * fine, [fine, fine], seed + 11) - .5) * .7;
    const grain = voronoi(u * cells + wx, v * cells + wy, [cells, cells], seed);
    // Par endroits les sillons s'effacent et les grains voisins se rejoignent.
    const open = smooth(.3, .65, tileNoise(u * fine, v * fine, [fine, fine], seed + 12));
    const dome = mix(1, smooth(0, .7, grain.edge), .45 + .55 * open);
    const pore = smooth(.72, .9, tileNoise(u * cells * 3, v * cells * 3, [cells * 3, cells * 3], seed + 1));
    const bend = (fbm(u * 4, v * 4, [4, 4], 4, seed + 6) - .5) * 1.4;
    const fold = voronoi(u * 5 + bend, v * 5 - bend, [5, 5], seed + 7);
    const worn = smooth(.42, .7, fbm(u * 3, v * 3, [3, 3], 3, seed + 8));
    const crease = (1 - smooth(0, .14, fold.edge)) * worn;
    const patina = fbm(u * 4, v * 4, [4, 4], 4, seed + 2);
    return {
      tone: .73 + .045 * dome + .2 * (patina - .5) + .02 * (grain.id - .5) - .09 * crease - .03 * pore,
      height: .6 * dome * (.8 + .35 * grain.id) - .14 * pore - .5 * crease,
      // Le sommet des grains, poli par l'usage, brille davantage que les sillons.
      roughness: mix(.46, .3, dome) + .05 * crease - .05 * worn * dome
    };
  }
};

// Laine bouclée : des boucles de fil serrées, chacune un anneau bombé, posées à la volée sur un fond sombre.
export const CURLY = {
  cells: pixels => Math.max(12, Math.min(26, Math.round(pixels / 20))),
  normal: cells => 40 / cells,
  sample(u, v, cells, seed = 43) {
    let height = 0, tone = .62;
    const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (let layer = 0; layer < 2; layer++) {
      const wx = ((xi + i) % cells + cells) % cells, wy = ((yi + j) % cells + cells) % cells, s = seed + layer * 13;
      const dx = x - (xi + i + hash2(wx, wy, s) * .9 + layer * .3), dy = y - (yi + j + hash2(wx, wy, s + 1) * .9 + layer * .3);
      const radius = .42 + .2 * hash2(wx, wy, s + 2), thread = .23;
      const off = (Math.hypot(dx, dy) - radius) / thread;
      if (Math.abs(off) >= 1) continue;
      // Boucle ouverte : un quart manque, là où le fil rentre dans la trame.
      const open = Math.cos(Math.atan2(dy, dx) - hash2(wx, wy, s + 3) * 6.283);
      const body = Math.sqrt(1 - off * off) * (.55 + .45 * hash2(wx, wy, s + 4)) * smooth(-1, -.45, open);
      if (body <= height) continue;
      height = body;
      // Brins tordus le long du fil.
      tone = .62 + .3 * body + .05 * Math.sin((Math.atan2(dy, dx) * radius * 3 + off * 1.6) * 6.283);
    }
    const fuzz = tileNoise(u * cells * 6, v * cells * 6, [cells * 6, cells * 6], seed + 5);
    return { tone: tone + .1 * (fuzz - .5), height: height + .12 * fuzz, roughness: .92 + .07 * fuzz };
  }
};

// Givre : des fougères de glace (nervure et barbes à 60°) parties de germes, sur un voile granuleux.
export const FROST = {
  seeds: 16,
  sample(u, v, seed = 71) {
    let ice = 0;
    // Deux tailles de cristaux ; chaque germe ne pousse que quelques branches, courbes et inégales.
    for (const [cells, weight, salt] of [[3, 1, 0], [6, .75, 31], [11, .45, 67]]) {
      const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const wx = ((xi + i) % cells + cells) % cells, wy = ((yi + j) % cells + cells) % cells, k = seed + salt;
        const dx = x - (xi + i + hash2(wx, wy, k)), dy = y - (yi + j + hash2(wx, wy, k + 1));
        const r = Math.hypot(dx, dy);
        if (r > 1.1) continue;
        const step = 6.283 / 7, turn = Math.atan2(dy, dx) - hash2(wx, wy, k + 2) * 6.283 - r * r * (hash2(wx, wy, k + 3) - .5) * 2.2;
        const arm = ((Math.round(turn / step) % 7) + 7) % 7, present = hash2(wx * 7 + arm, wy, k + 7);
        if (present < .38) continue;
        const angle = turn - Math.round(turn / step) * step;
        const along = r * Math.cos(angle), across = Math.abs(r * Math.sin(angle)), length = .25 + 1.3 * (present - .38);
        if (along <= 0 || along > length) continue;
        const taper = 1 - along / length;
        const spine = 1 - Math.min(1, across / (.008 + .022 * taper));
        // Barbes : lignes obliques à 60° de la nervure, de longueur irrégulière.
        const barb = (along - across * .58) * 19, index = Math.round(barb);
        const reach = (.08 + .2 * hash2(index, arm, k + 9)) * taper + .012;
        const side = across < reach ? (1 - Math.min(1, Math.abs(barb - index) * 3)) * (1 - across / reach) : 0;
        ice = Math.max(ice, weight * Math.max(spine, side * .9));
      }
    }
    const veil = fbm(u * 5, v * 5, [5, 5], 5, seed + 5), grain = tileNoise(u * 140, v * 140, [140, 140], seed + 6);
    const sparkle = smooth(.74, .95, grain);
    return {
      tone: .66 + .3 * ice + .18 * (veil - .5) + .1 * sparkle,
      height: ice * .7 + veil * .22 + sparkle * .15,
      roughness: Math.max(.08, .48 - .26 * ice - .2 * sparkle)
    };
  }
};

// Points ronds semés au hasard (éclats, bulles) : `rate` fixe la part de cellules occupées.
export function pocks(u, v, cells, rate, seed) {
  const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y);
  let out = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const wx = ((xi + i) % cells + cells) % cells, wy = ((yi + j) % cells + cells) % cells;
    if (hash2(wx, wy, seed) > rate) continue;
    const radius = .2 + .45 * hash2(wx, wy, seed + 1) ** 2;
    const d = Math.hypot(x - (xi + i + hash2(wx, wy, seed + 2)), y - (yi + j + hash2(wx, wy, seed + 3)));
    out = Math.max(out, 1 - smooth(radius * .55, radius, d));
  }
  return out;
}

// Détail minéral commun aux pierres : facettes, éclats arrondis et rares fêlures courtes.
export function mineral(u, v, seed) {
  const facet = fbm(u * 14, v * 14, [14, 14], 4, seed);
  // Une fêlure est un trait ouvert : la ligne d'un bruit, coupée par un masque étroit avant de se refermer.
  const line = 1 - Math.abs(fbm(u * 4, v * 4, [4, 4], 5, seed + 1) - .5) * 2;
  const crack = smooth(.982, .998, line) * smooth(.6, .72, fbm(u * 7, v * 7, [7, 7], 2, seed + 2));
  const pit = pocks(u, v, 56, .12, seed + 3);
  return { shade: 1 + .34 * (facet - .5) - .18 * crack - .17 * pit, relief: (facet - .5) * .16 - crack * .05 - pit * .08, crack, pit };
}

// Clivage de l'ardoise : des strates en terrasses, au bord net.
export function cleave(u, v, seed) {
  const t = fbm(u * 3, v * 5, [3, 5], 4, seed) * 11 + tileNoise(u * 40, v * 40, [40, 40], seed + 1) * .25;
  return (Math.floor(t) + smooth(.82, 1, t - Math.floor(t))) / 11;
}

// Détail de bois commun. u : sens du fil (périodique) ; t : en travers de la pièce, 0..1.
export function timber(u, t, seed) {
  const warp = fbm(u * 3, t * 2, [3, 64], 4, seed) - .5;
  // Au plus un nœud par pièce : les cernes le contournent.
  const at = hash2(1, 2, seed), across = .25 + .5 * hash2(3, 4, seed);
  const du = ((u - at + 1.5) % 1) - .5, near = Math.exp(-((du * 14) ** 2 + ((t - across) * 6) ** 2));
  const knot = hash2(5, 6, seed) > .45 ? smooth(.25, .7, near) : 0;
  const phase = (t + (t < across ? -.16 : .16) * near) * 8 + warp * 4.5, ring = phase - Math.floor(phase);
  const late = smooth(.5, .86, ring) * (1 - smooth(.9, 1, ring));
  const pore = smooth(.64, .86, tileNoise(u * 90, t * 64, [90, 4096], seed + 1));
  const fibre = tileNoise(u * 16, t * 110, [16, 4096], seed + 2) - .5;
  return { shade: 1.1 - .28 * late - .16 * pore + .2 * fibre - .32 * knot, relief: late * .05 - pore * .045 + fibre * .03, knot, pore };
}
