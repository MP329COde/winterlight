import { tileNoise, fbm, buildPbr } from './textures.js';
import { hash2, voronoi } from './texture-noise.js';
import { mineral, timber } from './material-recipes.js';

// Générateurs PBR procéduraux pour les murs, sur le modèle de src/textures.js.
// Chaque motif est tuilable (périodique en u, v ∈ [0, 1[) et renvoie la même structure
// que buildPbr : albédo, hauteur (0-1, joints et rainures bas) et rugosité.

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Palmette de damas sur une demi-case (x : distance à l'axe, 0..0,5 ; y : -0,5 en bas, 0,5 en haut).
// Chaque élément est une feuille en amande fendue d'une nervure ; le tout est cerné d'une ogive. Renvoie 0 à 1.
// [x, y, demi-largeur, demi-longueur, inclinaison]
const PALMETTE = [
  [0, .27, .045, .15, 0], [.085, .22, .035, .12, -.55], [.15, .13, .03, .1, -1.05], [0, .07, .075, .06, 0],
  [.11, -.02, .045, .14, -1.25], [.22, .02, .03, .085, -.35], [.2, -.14, .038, .12, -2.1], [.3, -.09, .022, .07, -2.7],
  [0, -.13, .04, .11, 0], [.09, -.24, .03, .11, -.9], [0, -.33, .065, .045, 0], [.07, -.4, .025, .065, -2.3], [.44, .3, .028, .09, .5], [.4, -.38, .03, .1, -.6]
];
function damaskShape(x, y) {
  let out = 0;
  for (const [cx, cy, width, length, lean] of PALMETTE) {
    const dx = x - cx, dy = y - cy, c = Math.cos(lean), s = Math.sin(lean);
    const across = dx * c + dy * s, along = (dy * c - dx * s) / length;
    if (Math.abs(along) >= 1) continue;
    const half = width * (1 - along * along) * (.85 + .15 * Math.abs(Math.cos(along * 9)));
    const body = smooth(.006, -.006, Math.abs(across) - half);
    out = Math.max(out, body * (1 - .8 * smooth(.008, .002, Math.abs(across)) * smooth(.85, .5, Math.abs(along))));
  }
  // Ogive : deux courbes qui se rejoignent en pointe et relient les motifs voisins.
  const edge = Math.abs(x - (.3 + .17 * Math.cos(y * Math.PI * 2)));
  const pearl = smooth(.03, .02, Math.hypot(x, y - .455)) + smooth(.022, .014, Math.hypot(x, y + .47));
  return Math.min(1, out + smooth(.011, .004, edge) * .8 + pearl);
}

export const wallGenerators = {
  // Badigeon à la chaux : nuages doux de pinceau, grain léger et bords de coups de brosse.
  limewash(size, { tone = [.82, .78, .7], seed = 21 } = {}) {
    return buildPbr(size, (u, v) => {
      const cloud = fbm(u * 3, v * 3, [3, 3], 4, seed);
      const stroke = fbm(u * 2, v * 12, [2, 12], 3, seed + 1);
      const grain = tileNoise(u * 128, v * 128, [128, 128], seed + 2);
      const s = .9 + .1 * cloud + .05 * (stroke - .5) + .02 * (grain - .5);
      return [tone[0] * s, tone[1] * s, tone[2] * s, cloud * .25 + stroke * .12 + grain * .04, .9 - .05 * cloud];
    }, { normalStrength: 1 });
  },

  // Papier peint à rayures verticales deux tons : filets fins et fibres du papier.
  stripes(size, { tone = [.86, .82, .74], stripe = [.55, .66, .6], seed = 22 } = {}) {
    return buildPbr(size, (u, v) => {
      const x = u * 16, idx = Math.floor(x), fx = x - idx;
      const inStripe = idx % 2 === 1 ? 1 : 0;
      const edge = Math.min(fx, 1 - fx);
      const pin = 1 - smooth(0, .03, edge);
      const n = fbm(u * 4, v * 6, [4, 6], 4, seed);
      const fibre = tileNoise(u * 256, v * 256, [256, 256], seed + 1);
      const base = inStripe ? stripe : tone;
      const s = (.94 + .06 * n) * (.97 + .03 * fibre) * (1 - .12 * pin);
      const c = base.map(x => x * s);
      return [...c, .05 * fibre + .04 * n - .05 * pin, .84 + .06 * fibre - .05 * inStripe];
    }, { normalStrength: .8 });
  },

  // Toile imprimée à l'encre : rameaux feuillus et baies, un rang sur deux décalé et retourné.
  toile(size, { tone = [.93, .9, .83], ink = [.33, .38, .45], seed = 23 } = {}) {
    return buildPbr(size, (u, v) => {
      const row = Math.floor(v * 4), x = u * 3 + (row % 2) * .5, column = Math.floor(x);
      const flip = (row + column) % 2 ? -1 : 1;
      const cx = (x - column - .5) * flip * 1.33, cy = (v * 4) % 1 - .5;
      const bend = x0 => .12 * Math.sin(x0 * 3.2);
      // Tige, puis feuilles en amande le long de la tige, de part et d'autre.
      let motif = Math.abs(cx) < .42 ? smooth(.018, .006, Math.abs(cy - bend(cx))) : 0;
      for (let i = 0; i < 7; i++) {
        const at = -.36 + i * .12, side = i % 2 ? 1 : -1, turn = side * .75;
        const dx = cx - at, dy = cy - bend(at);
        const along = dx * Math.cos(turn) + dy * Math.sin(turn), across = -dx * Math.sin(turn) + dy * Math.cos(turn);
        const k = along / (.2 - i * .012);
        if (k <= 0 || k >= 1) continue;
        const width = .045 * Math.sin(Math.PI * k);
        motif = Math.max(motif, smooth(width + .006, width - .006, Math.abs(across)) * (1 - .55 * smooth(.01, .002, Math.abs(across))));
      }
      for (const [bx, by] of [[.4, .13], [.45, .03], [.34, .05]]) motif = Math.max(motif, smooth(.036, .024, Math.hypot(cx - bx, cy - by)));
      const n = fbm(u * 8, v * 8, [8, 8], 4, seed);
      const fibre = tileNoise(u * 256, v * 256, [256, 256], seed + 1);
      const s = (.96 + .04 * n) * (.98 + .02 * fibre);
      const c = tone.map((c0, i) => mix(c0 * s, ink[i] * (.85 + .25 * n), motif * .85));
      return [...c, motif * .06 + fibre * .04 + n * .05, .8 - motif * .15 + fibre * .04];
    }, { normalStrength: .8 });
  },

  // Brique apparente rouge-orangé : joints de mortier clairs, rangs décalés, petites variations de teinte.
  brickwall(size, { tone = [.62, .3, .2], mortar = [1, 1, 1], seed = 24 } = {}) {
    const columns = 4, rows = 8;
    return buildPbr(size, (u, v) => {
      const y = v * rows, row = Math.floor(y), fy = y - row;
      // Arêtes irrégulières : aucune brique n'est tout à fait droite.
      const wobble = fbm(u * 24, v * 24, [24, 24], 3, seed + 5) - .5;
      const x = u * columns + (row % 2) * .5 + wobble * .03;
      const column = Math.floor(x), fx = x - column;
      const id = hash2(((column % columns) + columns) % columns, row, seed);
      const n = fbm(u * 10, v * 10, [10, 10], 4, seed + 1);
      const grain = tileNoise(u * 200, v * 200, [200, 200], seed + 2);
      const edge = Math.min(Math.min(fx, 1 - fx) * (columns / rows) * 2, Math.min(fy, 1 - fy) * 2) + wobble * .07;
      const brick = smooth(.06, .1, edge);
      const bevel = smooth(.04, .16, edge);
      const value = .82 + .3 * id + .12 * (n - .5);
      const grit = mineral(u + id, v, seed + 3);
      const brickColor = tone.map(c => c * value * (.9 + .15 * grain) * grit.shade);
      const mortarColor = [.74, .71, .66].map((c, i) => c * mortar[i] * (.9 + .15 * grain));
      const c = brickColor.map((x, i) => mix(mortarColor[i], x, brick));
      const height = bevel * .8 + .05 * grain * brick - .12 * (1 - brick) + grit.relief * brick;
      const roughness = mix(.95, .8 + .1 * grain, brick);
      return [...c, height, roughness];
    }, { normalStrength: 2.4 });
  },

  // Brique peinte en blanc : peinture cassée par petites reprises rares, brique rouge désaturée dessous.
  whitebrick(size, { tone = [.9, .89, .85], base = [.55, .32, .26], seed = 25 } = {}) {
    const columns = 4, rows = 8;
    return buildPbr(size, (u, v) => {
      const y = v * rows, row = Math.floor(y), fy = y - row;
      const x = u * columns + (row % 2) * .5;
      const column = Math.floor(x), fx = x - column;
      const id = hash2(((column % columns) + columns) % columns, row, seed);
      const n = fbm(u * 10, v * 10, [10, 10], 4, seed);
      const grain = tileNoise(u * 200, v * 200, [200, 200], seed + 1);
      // Reprises : seuil sur un fbm haute fréquence, donc petites taches rares aux bords irréguliers.
      const patch = smooth(.64, .69, fbm(u * 12, v * 24, [12, 24], 3, seed + 2) + .04 * (grain - .5));
      const edge = Math.min(Math.min(fx, 1 - fx) * (columns / rows) * 2, Math.min(fy, 1 - fy) * 2);
      const brick = smooth(.06, .1, edge);
      const bevel = smooth(.04, .16, edge);
      // Peinture blanche cassée : légères variations par brique.
      const value = 1 + .03 * (id * 2 - 1);
      const paint = tone.map(c => c * value * (.97 + .03 * n) * (.98 + .02 * grain));
      const exposed = base.map(c => c * (.9 + .2 * n) * (.94 + .08 * grain));
      const paintOrBrick = paint.map((x, i) => mix(x, exposed[i], patch * .92));
      // Joints gris clair, un peu en creux.
      const mortarColor = [.78, .78, .76].map(c => c * (.92 + .12 * grain));
      const c = paintOrBrick.map((x, i) => mix(mortarColor[i], x, brick));
      const height = bevel * .8 + .04 * grain * brick - .12 * (1 - brick) - .03 * patch * brick;
      const roughness = mix(.95, .7 + .15 * grain + .1 * patch, brick);
      return [...c, height, roughness];
    }, { normalStrength: 2.2 });
  },

  // Rondins horizontaux de chalet : six rondins par tuile, ombrage cylindrique, fil du bois horizontal,
  // teinte miel/brun par rondin, fentes de séchage fines et joint de calfeutrage crème.
  logwall(size, { tone = [.5, .3, .18], chink = [.9, .85, .72], seed = 26 } = {}) {
    const logs = 6, honey = [.72, .5, .28];
    return buildPbr(size, (u, v) => {
      const y = v * logs, row = Math.floor(y), fy = y - row;
      // Joint de calfeutrage : 8 % de la bande, moitié sur chaque bord.
      const joint = 1 - smooth(.035, .045, Math.min(fy, 1 - fy));
      // Rondin cylindrique : t parcourt le rondin, sin(pi t) donne le profil.
      const t = Math.min(1, Math.max(0, (fy - .04) / .92));
      const cyl = Math.sin(Math.PI * t);
      const shade = .55 + .45 * cyl;
      // Teinte par rondin : mélange miel/brun et variation de ±10 %.
      const h = hash2(row, 3, seed);
      const tint = 1 + .1 * (2 * h - 1);
      const base = tone.map((c, i) => mix(c, honey[i], h * .6) * tint);
      // Fil du bois : bruit étiré (u ×1, v ×40) donnant des stries horizontales fines.
      const fibre = fbm(u, v * 40, [1, 40], 4, seed + row);
      // Fentes de séchage : quelques fines fissures horizontales, sur une partie des rondins.
      const cy = .25 + .5 * hash2(row, 7, seed);
      const hasCrack = hash2(row, 9, seed) > .45;
      const line = 1 - smooth(.008, .02, Math.abs(fy - cy));
      const along = smooth(.58, .66, tileNoise(u * 3, row + .5, [3, 6], seed + 5));
      const crack = hasCrack ? line * along : 0;
      const figure = timber(u, t, seed + row * 11);
      const s = shade * (.9 + .18 * fibre) * (1 - .5 * crack) * figure.shade;
      const logC = base.map(x => x * s);
      const chinkC = chink.map(c => c * (.95 + .05 * fibre));
      const c = logC.map((x, i) => mix(x, chinkC[i], joint));
      const height = cyl * .7 + .04 * fibre - joint * .3 - crack * .12 + figure.relief * (1 - joint);
      const roughness = .72 + .2 * (1 - cyl) + .06 * fibre + .1 * joint;
      return [...c, height, roughness];
    }, { normalStrength: 2.2 });
  },

  // Lambris horizontal à lames peintes : rainures sombres entre les planches, léger veinage.
  shiplap(size, { tone = [.86, .84, .78], seed = 27 } = {}) {
    const boards = 6;
    return buildPbr(size, (u, v) => {
      const y = v * boards, row = Math.floor(y), fy = y - row;
      const seam = Math.min(fy, 1 - fy);
      const groove = 1 - smooth(.0, .04, seam);
      const n = fbm(u * 2, v * 12, [2, 12], 4, seed + row);
      const grain = tileNoise(u * 180, v * 6, [180, 6], seed + 1);
      const board = .95 + .05 * ((hash2(row, 3, seed) - .5) * 2);
      // Sous la peinture, le fil du bois se devine.
      const figure = timber(u, fy, seed + row * 13);
      const s = board * (.94 + .06 * n) * (.97 + .03 * grain) * (1 - .4 * groove) * (.82 + .18 * figure.shade);
      const c = tone.map(x => x * s);
      const height = .5 - groove * .5 + .03 * grain + figure.relief * .6;
      const roughness = .66 + .1 * grain + .15 * groove;
      return [...c, height, roughness];
    }, { normalStrength: 2 });
  },

  // Lambris vertical étroit à baguettes : chaque lame a un bord arrondi et une rainure entre elles.
  beadboard(size, { tone = [.9, .89, .85], seed = 28 } = {}) {
    const beads = 12;
    return buildPbr(size, (u, v) => {
      const x = u * beads, col = Math.floor(x), fx = x - col;
      // Baguette : bombé arrondi au centre de chaque lame, rainure sombre aux jointures.
      const round = Math.sqrt(Math.max(0, 1 - Math.pow(fx * 2 - 1, 2)));
      const seam = Math.min(fx, 1 - fx);
      const groove = 1 - smooth(.0, .06, seam);
      const n = fbm(u * 3, v * 6, [3, 6], 3, seed + col);
      const grain = tileNoise(u * 6, v * 200, [6, 200], seed + 1);
      const s = (.92 + .08 * round) * (.95 + .05 * n) * (.97 + .03 * grain) * (1 - .35 * groove);
      const c = tone.map(x => x * s);
      const height = round * .6 + .03 * n - groove * .35;
      const roughness = .7 + .1 * (1 - round) + .08 * grain + .08 * groove;
      return [...c, height, roughness];
    }, { normalStrength: 2.2 });
  },

  // Moellons de pierre sèche irréguliers : pierres de tailles variées, joints sombres, faces bombées.
  stonewall(size, { tone = [.5, .47, .43], mortar = [1, 1, 1], seed = 29 } = {}) {
    const cells = 4, rows = 6, wrap = (n, m) => ((n % m) + m) % m;
    return buildPbr(size, (u, v) => {
      const warp = fbm(u * 3, v * 3, [3, 3], 3, seed + 7) - .5, warp2 = fbm(u * 5, v * 5, [5, 5], 3, seed + 8) - .5;
      const x = u * cells + warp * .5, y = v * rows + warp2 * .5;
      const cx = Math.floor(x), cy = Math.floor(y);
      let d1 = 9, d2 = 9, id = 0, id2 = 0;
      for (let i = cx - 2; i <= cx + 2; i++) for (let j = cy - 2; j <= cy + 2; j++) {
        const wi = wrap(i, cells), wj = wrap(j, rows);
        const d = Math.hypot((x - i - .15 - .7 * hash2(wi, wj, seed)) * 1.15, y - j - .2 - .6 * hash2(wi, wj, seed + 9));
        if (d < d1) { d2 = d1; d1 = d; id = hash2(wi, wj, seed + 3); id2 = hash2(wi, wj, seed + 5); }
        else if (d < d2) d2 = d;
      }
      const edge = d2 - d1 + (tileNoise(u * 40, v * 40, [40, 40], seed + 2) - .5) * .1;
      const seam = smooth(.05, .13, edge);
      const dome = Math.pow(smooth(.02, .45, edge), .55);
      const n = fbm(u * 10, v * 10, [10, 10], 5, seed + 1);
      const grain = tileNoise(u * 160, v * 160, [160, 160], seed + 3);
      const value = .72 + .45 * id;
      const stone = tone.map((c, i) => c * value * (1 + .16 * (id2 - .5) * (1 - i)) * (.88 + .2 * grain) * (.7 + .6 * n));
      const c = stone.map((x0, i) => mix([.3, .28, .25][i] * mortar[i] * (.8 + .3 * grain), x0, seam));
      const height = dome * .7 + .25 * n * seam + .04 * grain;
      return [...c, height, mix(.97, .8 + .12 * grain, seam)];
    }, { normalStrength: 3 });
  },

  // Tenture en velours : grain fin de tissu, sheen simulé par une rugosité élevée et peu variable.
  velvet(size, { tone = [.36, .1, .14], seed = 30 } = {}) {
    return buildPbr(size, (u, v) => {
      const n = fbm(u * 4, v * 4, [4, 4], 3, seed);
      const weave = tileNoise(u * 256, v * 256, [256, 256], seed + 1);
      const pile = tileNoise(u * 512, v * 512, [512, 512], seed + 2);
      const s = (.85 + .15 * n) * (.9 + .1 * weave) * (.95 + .05 * pile);
      const c = tone.map(x => x * s);
      return [...c, .08 * weave + .04 * pile + .05 * n, .8 + .06 * (1 - weave)];
    }, { normalStrength: .6 });
  },

  // Enduit tadelakt lissé et ciré : surface presque continue, légère brillance, traces de truelle.
  tadelakt(size, { tone = [.78, .66, .52], seed = 31 } = {}) {
    return buildPbr(size, (u, v) => {
      const n = fbm(u * 3, v * 3, [3, 3], 3, seed);
      const trowel = fbm(u * 6 + n, v * 2, [6, 2], 3, seed + 1);
      const grain = tileNoise(u * 200, v * 200, [200, 200], seed + 2);
      const s = (.92 + .06 * n - .03 * trowel) * (.98 + .02 * grain);
      const c = tone.map(x => x * s);
      // Rugosité basse et variable : les zones lissées au galet brillent davantage.
      const roughness = .3 + .1 * trowel + .05 * grain;
      return [...c, .03 * n + .02 * trowel + .01 * grain, roughness];
    }, { normalStrength: .6 });
  },

  // Béton banché : veinures de planches du coffrage, trous de banche réguliers en grille.
  concretewall(size, { tone = [.6, .6, .58], seed = 32 } = {}) {
    const holes = 4;
    return buildPbr(size, (u, v) => {
      const n = fbm(u * 6, v * 6, [6, 6], 4, seed);
      const plank = fbm(u * 2, v * 16, [2, 16], 3, seed + 1);
      const grain = tileNoise(u * 220, v * 220, [220, 220], seed + 2);
      // Trous de banche : cercles réguliers sur une grille, creux peu profonds.
      const hx = (u * holes) % 1 - .5, hy = (v * holes) % 1 - .5;
      const r = Math.hypot(hx, hy);
      const hole = 1 - smooth(.04, .06, r);
      const s = (.9 + .1 * n) * (.95 + .05 * plank) * (.97 + .03 * grain) * (1 - .25 * hole);
      const c = tone.map(x => x * s);
      const height = .1 * n + .05 * plank + .03 * grain - hole * .25;
      const roughness = .85 + .08 * grain - .05 * hole;
      return [...c, height, roughness];
    }, { normalStrength: 2 });
  },

  // Papier peint damassé tonal : une cellule 3 × 3 par tuile, symétrie miroir (axes et diagonales)
  // grâce à damaskShape. Motif mat sur fond satiné, encre proche du fond : contraste faible.
  damask(size, { tone = [.3, .18, .16], ink = [.43, .26, .22], seed = 47 } = {}) {
    return buildPbr(size, (u, v) => {
      // Une palmette symétrique par case, une colonne sur deux descendue d'une demi-case.
      const x = u * 4, column = Math.floor(x), y = v * 3 + (column % 2) * .5;
      const m = damaskShape(Math.abs(x - column - .5), .5 - (y - Math.floor(y)));
      const n = fbm(u * 6, v * 6, [6, 6], 3, seed);
      const grain = tileNoise(u * 200, v * 200, [200, 200], seed + 1);
      const s = (.95 + .05 * n) * (.985 + .015 * grain);
      const base = tone.map(c => c * s);
      const c = base.map((x, i) => mix(x, ink[i] * (.95 + .05 * n), m * .9));
      return [...c, m * .04 + .02 * grain, mix(.36 + .04 * grain, .8, m)];
    }, { normalStrength: 1 });
  },

  // Panneaux de bois peints : quatre panneaux moulurés par tuile (bords biseautés, rainures sombres), peinture satinée.
  woodpanel(size, { tone = [.78, .74, .66], seed = 48 } = {}) {
    const cols = 2, rows = 2;
    return buildPbr(size, (u, v) => {
      const x = u * cols, y = v * rows;
      const fx = x - Math.floor(x), fy = y - Math.floor(y);
      // Distance au bord du panneau : rainure à l'extérieur, bombé au centre.
      const edge = Math.min(Math.min(fx, 1 - fx), Math.min(fy, 1 - fy));
      const groove = 1 - smooth(.02, .05, edge);
      const bevel = smooth(.05, .14, edge);
      const id = hash2(Math.floor(x), Math.floor(y), seed);
      const n = fbm(u * 3, v * 6, [3, 6], 3, seed + 1);
      // Fil du bois sous la peinture : stries verticales très atténuées.
      const fibre = tileNoise(u * 8, v * 240, [8, 240], seed + 2);
      const s = (.97 + .03 * id) * (.96 + .04 * n) * (.98 + .02 * fibre) * (1 - .3 * groove);
      const c = tone.map(x => x * s);
      const height = bevel * .6 + .03 * fibre - groove * .3;
      const roughness = .5 + .08 * fibre + .1 * groove;
      return [...c, height, roughness];
    }, { normalStrength: 1.6 });
  },

  // Crépi rustique : enduit grenu à la taloche, grains de sable et micro-reliefs irréguliers.
  roughcast(size, { tone = [.72, .62, .48], seed = 49 } = {}) {
    return buildPbr(size, (u, v) => {
      const lump = fbm(u * 10, v * 10, [10, 10], 5, seed);
      const grit = tileNoise(u * 180, v * 180, [180, 180], seed + 1);
      const speck = smooth(.72, .86, tileNoise(u * 120, v * 120, [120, 120], seed + 2));
      const cloud = fbm(u * 3, v * 3, [3, 3], 3, seed + 3);
      const s = (.88 + .12 * lump) * (.9 + .1 * grit) * (.97 + .03 * cloud);
      const c = tone.map((x, i) => x * s * (1 - .25 * speck) + .1 * speck * (i === 0 ? 1 : 0));
      const height = .5 * lump + .3 * grit + .15 * speck;
      const roughness = .9 + .06 * grit - .05 * lump;
      return [...c, height, roughness];
    }, { normalStrength: 2.4 });
  },

  // Carreaux de faïence blancs : carreaux carrés émaillés 4 × 4 par tuile, joint de coulis
  // (teinte réglable par `mortar`, multiplicateur blanc = inchangé), craquelures très fines.
  faience(size, { tone = [.93, .93, .9], grout = [.7, .7, .68], mortar = [1, 1, 1], seed = 50 } = {}) {
    const cells = 4;
    return buildPbr(size, (u, v) => {
      const x = u * cells, y = v * cells;
      const fx = x - Math.floor(x), fy = y - Math.floor(y);
      const ci = Math.floor(x), cj = Math.floor(y);
      const edge = Math.min(Math.min(fx, 1 - fx), Math.min(fy, 1 - fy));
      const joint = smooth(.02, .05, edge);
      const bevel = smooth(.0, .08, edge);
      const id = hash2(((ci % cells) + cells) % cells, ((cj % cells) + cells) % cells, seed);
      const n = fbm(u * 6, v * 6, [6, 6], 3, seed + 1);
      const grain = tileNoise(u * 200, v * 200, [200, 200], seed + 2);
      const crackle = smooth(.9, .97, tileNoise(u * 60, v * 60, [60, 60], seed + 3));
      const glaze = tone.map(c => c * (.98 + .02 * id) * (.99 + .01 * n) * (1 - .04 * crackle));
      const groutColor = grout.map((c, i) => c * mortar[i] * (.95 + .05 * grain));
      const c = glaze.map((x, i) => mix(groutColor[i], x, joint));
      const height = bevel * .25 + .02 * grain - (1 - joint) * .1;
      const roughness = mix(.9, .18 + .05 * grain + .06 * crackle, joint);
      return [...c, height, roughness];
    }, { normalStrength: 1 });
  },

  // Bois brûlé (shou sugi ban) : planches verticales carbonisées, peau craquelée en réseau clair.
  burntwood(size, { tone = [.2, .165, .14], seed = 51 } = {}) {
    const boards = 6;
    return buildPbr(size, (u, v) => {
      const x = u * boards, col = Math.floor(x), fx = x - col;
      const seam = Math.min(fx, 1 - fx);
      const groove = 1 - smooth(0, .035, seam);
      // Charbonnage en « peau de crocodile » : pavés allongés, séparés par des crevasses, légèrement satinés.
      const bend = fbm(u * 8, v * 6, [8, 6], 3, seed + 1) - .5;
      const cell = voronoi(u * boards * 3 + bend * .9, v * 11 + bend * 1.6, [boards * 3, 11], seed + 4);
      const plate = smooth(.03, .2, cell.edge);
      const n = fbm(u * 6, v * 4, [6, 4], 4, seed + col);
      const grain = tileNoise(u * 120, v * 40, [120, 40], seed + 2);
      const char = .8 + .4 * hash2(col, 3, seed);
      const s = char * (.85 + .3 * n) * (.82 + .36 * grain) * (.8 + .4 * cell.id) * (1 - .4 * groove);
      const c = tone.map(value => value * s * mix(.4, 1.12, plate));
      const height = plate * (.35 + .1 * cell.id) + .12 * n + .06 * grain - groove * .4;
      const roughness = mix(.95, .5 + .25 * grain, plate);
      return [...c, height, roughness];
    }, { normalStrength: 2.4 });
  },

  // Papier gaufré : motif en relief répété (losanges et pointillés), teinte claire et mate.
  embossed(size, { tone = [.86, .84, .76], seed = 52 } = {}) {
    return buildPbr(size, (u, v) => {
      const cx = (u * 6) % 1 - .5, cy = (v * 6) % 1 - .5;
      // Losange en relief : bombé au centre, bord net, double liseré creux autour (filet gaufré).
      const diamond = Math.abs(cx) + Math.abs(cy);
      const body = smooth(.4, .36, diamond);
      const rim = smooth(.02, .0, Math.abs(diamond - .36)) * (1 - smooth(.3, .2, diamond)) * .5;
      const emboss = body * (1 - .5 * smooth(.2, .0, diamond));
      // Petits points en creux sur la grille fine, ombre portée des reliefs (approximée par la hauteur).
      const dots = smooth(.11, .06, Math.hypot((u * 24) % 1 - .5, (v * 24) % 1 - .5));
      const n = fbm(u * 4, v * 4, [4, 4], 3, seed);
      const fibre = tileNoise(u * 220, v * 220, [220, 220], seed + 1);
      const s = (.95 + .05 * n) * (.98 + .02 * fibre) * (1 - .06 * emboss + .04 * rim);
      const c = tone.map(x => x * s);
      const height = .3 + .6 * emboss - .5 * rim - .45 * dots + .03 * fibre;
      const roughness = .8 + .05 * fibre - .08 * emboss;
      return [...c, height, roughness];
    }, { normalStrength: 3 });
  },
};
