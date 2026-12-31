// Matières des surfaces du terrain : brins, feuilles, cailloux et copeaux dessinés un par un sur un
// carré raccordable. Module pur (ni DOM ni three.js) et déterministe.
// Résultat : `color` (sRGB, alpha = hauteur) et `detail` (pente x, pente y, rugosité).
import { fbm, hash2, mix, smooth, tileNoise, voronoi } from './texture-noise.js';

// Largeur réelle couverte par une répétition (m).
export const GROUND_TILES = {
  grass: 1.1, drygrass: 1.2, moss: 1, leaves: 1.3, soil: 1.4, mud: 1.8, sand: 1.6, gravel: .9,
  paving: 2, rock: 2.6, ice: 3.2, bark: 1.1
};

const clamp = v => Math.max(0, Math.min(1, v));
const shade = (color, k) => [color[0] * k, color[1] * k, color[2] * k];
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

function canvas(size) {
  const height = new Float32Array(size * size), color = new Float32Array(size * size * 3), rough = new Float32Array(size * size);
  return {
    size, height, color, rough,
    // Fond : `run(u, v)` → [couleur, hauteur, rugosité], u et v de 0 à 1.
    fill(run) {
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const [c, h, r] = run(x / size, y / size), i = y * size + x;
        color.set(c, i * 3); height[i] = h; rough[i] = r;
      }
      return this;
    },
    // Objets posés au hasard, en unités de 512 px ; le plus haut reste visible, les bords se raccordent.
    // `shape(x, y, pick)` : x le long de l'objet et y en travers, de -1 à 1 → [hauteur, clarté] ou null.
    scatter(count, seed, make) {
      const unit = size / 512;
      for (let n = 0; n < count; n++) {
        const pick = k => hash2(n, k, seed);
        const { a, b, angle = pick(3) * 6.2832, tone, lift = 0, gloss, shape } = make(pick);
        const cx = pick(1) * size, cy = pick(2) * size, rx = a * unit, ry = b * unit, reach = Math.ceil(Math.max(rx, ry) * 1.2);
        const cos = Math.cos(angle), sin = Math.sin(angle);
        for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
          const x = (dx * cos + dy * sin) / rx, y = (dy * cos - dx * sin) / ry;
          const hit = shape(x, y, pick);
          if (!hit) continue;
          const i = ((Math.floor(cy) + dy + size) % size) * size + (Math.floor(cx) + dx + size) % size;
          const h = lift + hit[0];
          if (h <= height[i]) continue;
          height[i] = h; rough[i] = gloss;
          color.set(shade(tone, hit[1]), i * 3);
        }
      }
      return this;
    },
    // Grain fin par-dessus tout.
    speckle(amount, seed) {
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const k = 1 + (hash2(x, y, seed) - .5) * amount, i = (y * size + x) * 3;
        color[i] *= k; color[i + 1] *= k; color[i + 2] *= k;
      }
      return this;
    },
    bake(relief) {
      const out = new Uint8Array(size * size * 4), detail = new Uint8Array(size * size * 4);
      const at = (x, y) => height[((y + size) % size) * size + (x + size) % size];
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const i = y * size + x, k = i * 4;
        for (let c = 0; c < 3; c++) out[k + c] = Math.round(clamp(color[i * 3 + c]) * 255);
        out[k + 3] = Math.round(clamp(height[i]) * 255);
        const sx = (at(x - 1, y) - at(x + 1, y)) * relief * size / 512, sy = (at(x, y - 1) - at(x, y + 1)) * relief * size / 512;
        detail.set([Math.round(clamp(.5 + sx / 2) * 255), Math.round(clamp(.5 + sy / 2) * 255), Math.round(clamp(rough[i]) * 255), 255], k);
      }
      return { color: out, detail };
    }
  };
}

// Caillou bombé au contour irrégulier.
const pebble = (x, y, pick) => {
  const turn = Math.atan2(y, x), edge = 1 + .16 * Math.sin(turn * 3 + pick(7) * 6) + .1 * Math.sin(turn * 5 + pick(8) * 6);
  const d = (x * x + y * y) / (edge * edge);
  return d >= 1 ? null : [.3 + .55 * Math.sqrt(1 - d), .72 + .34 * Math.sqrt(1 - d) - .12 * (y > .3) + .06 * Math.sin(x * 9 + pick(9) * 6)];
};
// Brin effilé, plus clair vers la pointe.
const blade = (x, y, pick) => {
  const bent = y - (pick(7) - .5) * 1.6 * (1 - x * x), width = (1 - x) / 2;
  return x <= -1 || x >= 1 || Math.abs(bent) >= width + .12 ? null : [.25 + .25 * (x + 1) + .1 * pick(8), .7 + .28 * (x + 1) - .25 * Math.abs(bent)];
};
// Feuille pointue avec sa nervure et ses veines.
const leaf = (x, y, pick) => {
  const width = (1 - x * x) * (.9 + .1 * Math.sin(x * 17 + pick(7) * 6));
  if (Math.abs(x) >= 1 || Math.abs(y) >= width) return null;
  const rib = Math.abs(y) < .07, vein = Math.abs(((x * 3.2 - Math.abs(y) * 2.4) % 1 + 1) % 1 - .5) < .09;
  return [.2 + .12 * (1 - Math.abs(y) / width) + .1 * x * (pick(8) - .5), (rib ? .62 : vein ? .82 : 1) * (.86 + .24 * Math.abs(y))];
};
// Copeau anguleux, fibres dans la longueur.
const chip = (x, y, pick) => {
  const cut = Math.max(Math.abs(x) + .25 * y * (pick(7) - .5) * 4, Math.abs(y) + .3 * x * (pick(8) - .5), (Math.abs(x) + Math.abs(y)) * (.62 + .2 * pick(9)));
  if (cut >= 1) return null;
  const fibre = Math.sin(y * 13 + 2.2 * Math.sin(x * 3 + pick(10) * 6)) * .5 + Math.sin(y * 29 + x * 2) * .25;
  return [.45 + .2 * fibre * .4 + .25 * Math.min(1, (1 - cut) * 4), .9 + .22 * fibre - .2 * (cut > .86)];
};
const tones = (list, pick, k = 4) => shade(list[Math.floor(pick(k) * list.length)], .82 + .36 * pick(k + 1));
const ground = (tone, seed, rough = .95, depth = .3) => (u, v) => {
  const n = fbm(u * 6, v * 6, [6, 6], 5, seed), fine = tileNoise(u * 128, v * 128, [128, 128], seed + 1);
  return [shade(tone, .65 + .55 * n + .2 * fine), n * depth, rough];
};

const BUILD = {
  grass: size => canvas(size).fill(ground([.16, .2, .07], 3)).scatter(5200, 5, pick => ({
    a: 9 + 13 * pick(6), b: 2.4, gloss: .85, lift: .3 * pick(9), shape: blade,
    tone: tones([[.27, .4, .1], [.33, .47, .13], [.2, .32, .09], [.42, .5, .18]], pick)
  })).bake(2.2),
  drygrass: size => canvas(size).fill(ground([.29, .22, .11], 7)).scatter(4200, 9, pick => ({
    a: 11 + 18 * pick(6), b: 2.2, gloss: .9, lift: .3 * pick(9), shape: blade,
    tone: tones([[.68, .56, .28], [.58, .45, .2], [.76, .66, .38], [.45, .4, .17]], pick)
  })).bake(2),
  moss: size => canvas(size).fill(ground([.14, .18, .05], 11)).scatter(3600, 13, pick => ({
    a: 4 + 8 * pick(6) ** 2, b: 4 + 8 * pick(6) ** 2, gloss: .97, lift: .35 * fbm(pick(1) * 7, pick(2) * 7, [7, 7], 3, 17), shape: pebble,
    tone: tones([[.24, .34, .07], [.34, .43, .09], [.17, .27, .07], [.45, .46, .14]], pick)
  })).speckle(.7, 19).bake(2.6),
  leaves: size => canvas(size).fill(ground([.17, .11, .06], 21)).scatter(520, 23, pick => ({
    a: 20 + 16 * pick(6), b: 11 + 8 * pick(9), gloss: .75, lift: .55 * pick(10), shape: leaf,
    tone: tones([[.62, .31, .08], [.5, .19, .06], [.68, .48, .14], [.39, .24, .11], [.55, .4, .2]], pick)
  })).speckle(.16, 29).bake(3),
  soil: size => canvas(size).fill(ground([.3, .2, .125], 31, .96, .4)).scatter(900, 33, pick => ({
    a: 3 + 11 * pick(6) ** 3, b: 3 + 8 * pick(6) ** 3, gloss: .94, shape: pebble,
    tone: tones([[.34, .23, .14], [.27, .18, .11], [.42, .32, .22]], pick)
  })).speckle(.28, 37).bake(2.4),
  mud: size => canvas(size).fill((u, v) => {
    const n = fbm(u * 4, v * 4, [4, 4], 6, 41), wet = 1 - smooth(.38, .52, n);
    return [shade([.22, .15, .09], .7 + .5 * n - .22 * wet), mix(n, .42, wet) * .7, mix(.72, .08, wet)];
  }).scatter(180, 43, pick => ({ a: 3 + 6 * pick(6), b: 3 + 4 * pick(9), gloss: .5, shape: pebble, tone: [.2, .14, .09] })).bake(1.6),
  sand: size => canvas(size).fill((u, v) => {
    const warp = fbm(u * 3, v * 3, [3, 3], 4, 47), ripple = Math.sin((v * 11 + u * 2 + warp * 2.2) * 6.2832) * .5 + .5;
    const fine = tileNoise(u * 256, v * 256, [256, 256], 53);
    return [shade([.76, .63, .41], .84 + .12 * ripple + .22 * fine), ripple * .35 + fine * .06, .9];
  }).speckle(.22, 59).bake(2),
  gravel: size => canvas(size).fill(ground([.26, .23, .19], 61)).scatter(2800, 63, pick => {
    const r = 5 + 10 * pick(6) ** 2;
    return { a: r, b: r * (.6 + .35 * pick(9)), gloss: .82, lift: .25 * pick(10), shape: pebble,
      tone: tones([[.56, .54, .5], [.44, .42, .4], [.62, .54, .43], [.36, .3, .25], [.7, .68, .64]], pick) };
  }).speckle(.24, 67).bake(3.2),
  paving: size => canvas(size).fill((u, v) => {
    const row = Math.floor(v * 10), x = u * 8 + (row % 2) * .5 + (hash2(row, 0, 71) - .5) * .3, col = Math.floor(x);
    const fx = x - col, fy = v * 10 - row, n = fbm(u * 24, v * 24, [24, 24], 4, 73);
    const edge = Math.min(fx, 1 - fx) * 1.25, side = Math.min(fy, 1 - fy), inside = smooth(.04, .2, Math.min(edge, side) + (n - .5) * .1);
    const stone = shade([.47, .44, .41], .75 + .4 * hash2((col + 8) % 8, row % 10, 79) + .3 * (n - .5));
    return [blend(shade([.22, .2, .18], .7 + .6 * n), stone, inside), inside * (.6 + .2 * n), mix(.95, .7, inside)];
  }).speckle(.14, 83).bake(3),
  rock: size => canvas(size).fill((u, v) => {
    const n = fbm(u * 5, v * 5, [5, 5], 6, 89), crack = voronoi(u * 6 + n * 1.6, v * 6 + n * 1.3, [6, 6], 97);
    const split = 1 - smooth(.01, .09, crack.edge), lichen = smooth(.6, .7, fbm(u * 11, v * 11, [11, 11], 4, 101));
    const stone = blend(shade([.45, .43, .4], .6 + .7 * n + .18 * (crack.id - .5)), [.55, .57, .43], lichen * .55);
    return [shade(stone, 1 - .5 * split), n * .7 + crack.id * .2 - split * .25, .9];
  }).speckle(.3, 103).bake(2.6),
  ice: size => canvas(size).fill((u, v) => {
    const n = fbm(u * 4, v * 4, [4, 4], 5, 107), crack = voronoi(u * 4 + n * 1.4, v * 4 + n * 1.1, [4, 4], 109);
    const line = 1 - smooth(.004, .03, crack.edge), frost = smooth(.52, .72, fbm(u * 7, v * 7, [7, 7], 5, 113));
    const base = blend([.33, .53, .66], [.56, .73, .82], n);
    return [blend(blend(base, [.86, .92, .96], frost * .7), [.93, .97, 1], line * .75), .5 + frost * .06 - line * .05, .06 + .5 * frost];
  }).bake(1.2),
  bark: size => canvas(size).fill(ground([.14, .08, .05], 127)).scatter(1000, 131, pick => ({
    a: 13 + 20 * pick(6), b: 7 + 9 * pick(11), gloss: .9, lift: .4 * pick(12), shape: chip,
    tone: tones([[.46, .24, .13], [.36, .19, .11], [.55, .33, .18], [.28, .17, .12]], pick)
  })).speckle(.3, 137).bake(3)
};

export const groundTexture = (name, size = 512) => BUILD[name](size);
