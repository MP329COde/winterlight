// Cartes d'une matière à partir de son motif raccordable : relief propre à chaque matière (le grain plus fin que
// le pixel est synthétisé), hauteur, normales OpenGL, rugosité et occlusion. Toutes les cartes restent
// périodiques. Module pur, déterministe.
import { hasard } from './motif.mjs';

// relief : amplitude en mètres ; maille : taille du détail synthétisé (m) ; photo : part du relief lue dans la clarté.
export const MATIERES = {
  bois: { relief: .0015, maille: .004, rugosite: .55, photo: .4, detail: 'fil', teinte: .09 },
  métal: { relief: .0002, maille: .003, rugosite: .35, photo: .1, detail: 'grain', teinte: .02 },
  pierre: { relief: .012, maille: .02, rugosite: .85, photo: .7, detail: 'grain', teinte: .08 },
  enduit: { relief: .002, maille: .006, rugosite: .9, photo: .3, detail: 'grain', teinte: .05 },
  béton: { relief: .0006, maille: .006, rugosite: .5, photo: .2, detail: 'grain', teinte: .07 },
  tissu: { relief: .001, maille: .004, rugosite: .95, photo: .2, detail: 'tissage', teinte: .08 },
  laine: { relief: .006, maille: .013, rugosite: 1, photo: .1, detail: 'mèches', teinte: .07 },
  cuir: { relief: .0008, maille: .006, rugosite: .75, photo: .3, detail: 'grain', teinte: .05 },
  neige: { relief: .006, maille: .02, rugosite: .75, photo: .5, detail: 'grain', teinte: .04 },
  glace: { relief: .001, maille: .02, rugosite: .15, photo: .4, detail: 'grain', teinte: .02 },
  autre: { relief: .001, maille: .006, rugosite: .7, photo: .5, detail: 'grain', teinte: .03 }
};

const borne = v => Math.min(1, Math.max(0, v));

// Bruit de valeur périodique : nx × ny cases sur toute la tuile, résultat dans 0…1.
function bruit(W, H, nx, ny, alea) {
  nx = Math.max(1, Math.round(nx)); ny = Math.max(1, Math.round(ny));
  const grille = Float32Array.from({ length: nx * ny }, alea), out = new Float32Array(W * H), doux = t => t * t * (3 - 2 * t);
  for (let y = 0; y < H; y++) {
    const fy = y * ny / H, y0 = Math.floor(fy), ty = doux(fy - y0), l0 = (y0 % ny) * nx, l1 = ((y0 + 1) % ny) * nx;
    for (let x = 0; x < W; x++) {
      const fx = x * nx / W, x0 = Math.floor(fx), tx = doux(fx - x0), a = x0 % nx, b = (x0 + 1) % nx;
      out[y * W + x] = (grille[l0 + a] * (1 - tx) + grille[l0 + b] * tx) * (1 - ty) + (grille[l1 + a] * (1 - tx) + grille[l1 + b] * tx) * ty;
    }
  }
  return out;
}

// Détail synthétisé, 0…1. ppm : pixels par mètre de la tuile.
function detail(genre, W, H, ppm, maille, sens, alea) {
  const nx = W / ppm / maille, ny = H / ppm / maille;
  if (genre === 'fil') {
    // Fil du bois : étiré le long du sens des lames.
    const debout = sens !== 'horizontal';
    const a = bruit(W, H, debout ? nx * 2 : nx / 30, debout ? ny / 30 : ny * 2, alea), b = bruit(W, H, debout ? nx * .6 : nx / 60, debout ? ny / 60 : ny * .6, alea);
    return a.map((v, i) => (v + b[i]) / 2);
  }
  if (genre === 'tissage') {
    const fils = Math.max(2, Math.round(nx * 2)), rangs = Math.max(2, Math.round(ny * 2)), irregulier = bruit(W, H, nx, ny, alea), out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x * fils / W, v = y * rangs / H, dessus = (Math.floor(u) + Math.floor(v)) & 1;
      const fil = Math.sin(Math.PI * ((dessus ? u : v) % 1));
      out[y * W + x] = .75 * fil + .25 * irregulier[y * W + x];
    }
    return out;
  }
  if (genre === 'mèches') {
    // Mèches : brins courts et courbés, posés au hasard sur le tore ; le plus haut l'emporte.
    const out = bruit(W, H, nx, ny, alea).map(v => v * .35), long = maille * ppm, rayon = Math.max(1, long * .17);
    const nombre = Math.round(W * H / (long * rayon * 1.1));
    for (let n = 0; n < nombre; n++) {
      let x = alea() * W, y = alea() * H, angle = alea() * Math.PI * 2;
      const courbe = (alea() - .5) * 3, haut = .55 + .45 * alea(), pas = Math.max(1, rayon * .6), etapes = Math.max(2, Math.round(long / pas));
      for (let e = 0; e < etapes; e++) {
        const r = rayon * (1 - .5 * e / etapes);
        for (let dy = -Math.ceil(r); dy <= r; dy++) for (let dx = -Math.ceil(r); dx <= r; dx++) {
          const d = (dx * dx + dy * dy) / (r * r);
          if (d >= 1) continue;
          const i = ((Math.round(y) + dy + H * 4) % H) * W + (Math.round(x) + dx + W * 4) % W, v = haut * (1 - .5 * d);
          if (v > out[i]) out[i] = v;
        }
        angle += courbe / etapes; x += Math.cos(angle) * pas; y += Math.sin(angle) * pas;
      }
    }
    return out;
  }
  const a = bruit(W, H, nx, ny, alea), b = bruit(W, H, nx * 2.7, ny * 2.7, alea);
  return a.map((v, i) => .6 * v + .4 * b[i]);
}

// Matière unie (béton, enduit…) : pas de motif à recopier. Des taches périodiques reçoivent, rang pour rang, les
// couleurs vraiment vues (les extrêmes, souvent des ombres ou des bords, sont laissés de côté).
export function moucheter(source, W, H, ppm, graine = 1) {
  const vus = [];
  for (let i = 0; i < source.w * source.h; i++) if (source.valide[i]) vus.push([.2126 * source.rvb[i * 3] + .7152 * source.rvb[i * 3 + 1] + .0722 * source.rvb[i * 3 + 2], i]);
  vus.sort((a, b) => a[0] - b[0]);
  const bas = Math.floor(vus.length * .15), etendue = Math.max(1, Math.floor(vus.length * .7)), alea = hasard(graine * 131 + 7);
  const champ = new Float32Array(W * H);
  for (const [maille, poids] of [[.35, .5], [.09, .3], [.02, .2]]) bruit(W, H, W / ppm / maille, H / ppm / maille, alea).forEach((v, i) => { champ[i] += v * poids; });
  const ordre = Uint32Array.from({ length: W * H }, (_, i) => i).sort((a, b) => champ[a] - champ[b]), rvb = new Float32Array(W * H * 3);
  ordre.forEach((i, rang) => { const s = vus[bas + Math.floor(rang / (W * H) * etendue)][1]; for (let k = 0; k < 3; k++) rvb[i * 3 + k] = source.rvb[s * 3 + k]; });
  return { rvb, w: W, h: H };
}

// Étoffe d'une seule couleur : les plis et les ombres vus ne font pas partie de la matière. Sa teinte est la moyenne
// des pixels du milieu ; les mèches ou le tissage viennent des cartes.
export function unir(source, W, H) {
  const vus = [];
  for (let i = 0; i < source.w * source.h; i++) if (source.valide[i]) vus.push([source.rvb[i * 3] + source.rvb[i * 3 + 1] + source.rvb[i * 3 + 2], i]);
  vus.sort((a, b) => a[0] - b[0]);
  const milieu = vus.slice(Math.floor(vus.length * .3), Math.ceil(vus.length * .75)), teinte = [0, 1, 2].map(k => milieu.reduce((s, [, i]) => s + source.rvb[i * 3 + k], 0) / milieu.length);
  return { rvb: Float32Array.from({ length: W * H * 3 }, (_, i) => teinte[i % 3]), w: W, h: H };
}

// Vrai si toute la surface est d'une même teinte (la clarté ne compte pas) : écart médian des parts de rouge et de bleu.
export function uneSeuleTeinte({ rvb, valide }, limite = .09, bord = .1) {
  const parts = [[], []];
  for (let i = 0; i < valide.length; i++) if (valide[i]) { const s = rvb[i * 3] + rvb[i * 3 + 1] + rvb[i * 3 + 2] + 1e-3; parts[0].push(rvb[i * 3] / s); parts[1].push(rvb[i * 3 + 2] / s); }
  return parts.every(l => { l.sort((a, b) => a - b); return l[Math.floor(l.length * (1 - bord))] - l[Math.floor(l.length * bord)] < limite; });
}

// Flou périodique rapide (trois moyennes glissantes).
export function flouTore(source, W, H, r) {
  let t = Float32Array.from(source);
  for (let passe = 0; passe < 3; passe++) for (const [long, lignes, pas, saut] of [[W, H, 1, W], [H, W, W, 1]]) {
    const out = new Float32Array(W * H);
    for (let l = 0; l < lignes; l++) {
      const lire = i => t[l * saut + ((i % long) + long) % long * pas];
      let somme = 0;
      for (let i = -r; i <= r; i++) somme += lire(i);
      for (let i = 0; i < long; i++) { out[l * saut + i * pas] = somme / (2 * r + 1); somme += lire(i + r + 1) - lire(i - r); }
    }
    t = out;
  }
  return t;
}

// Joints entre lames ou rangs : à la phase la plus sombre du profil moyen.
function joints(clarte, W, H, periode, sens, ppm) {
  const debout = sens !== 'horizontal', long = debout ? W : H, autre = debout ? H : W, p = Math.max(2, Math.round(periode));
  const profil = new Float32Array(p);
  for (let i = 0; i < long; i++) for (let j = 0; j < autre; j++) profil[i % p] += clarte[debout ? j * W + i : i * W + j];
  const creux = profil.indexOf(Math.min(...profil)), largeur = Math.max(1.5, .004 * ppm);
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = (((debout ? x : y) - creux) % p + p + p / 2) % p - p / 2;
    out[y * W + x] = Math.exp(-((d / largeur) ** 2));
  }
  return out;
}

// couleur : Float32Array linéaire W×H×3 (modifiée : le relief y laisse son ombre propre).
export function fabriquerCartes(couleur, W, H, { matiere, ppm, sens = null, periode = 0, graine = 1 }) {
  const m = MATIERES[matiere] ?? MATIERES.autre, n = W * H, alea = hasard(graine * 7919 + 1);
  const clarte = Float32Array.from({ length: n }, (_, i) => .2126 * couleur[i * 3] + .7152 * couleur[i * 3 + 1] + .0722 * couleur[i * 3 + 2]);
  const lisse = flouTore(clarte, W, H, Math.max(2, Math.round(.012 * ppm)));
  let ecart = 0;
  for (let i = 0; i < n; i++) ecart += (clarte[i] - lisse[i]) ** 2 / n;
  ecart = Math.sqrt(ecart) || 1;
  const synth = detail(m.detail, W, H, ppm, m.maille, sens, alea);
  const rainures = periode && (matiere === 'bois' || matiere === 'pierre') ? joints(clarte, W, H, periode, sens, ppm) : null;

  const hauteur = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const vu = borne(.5 + (clarte[i] - lisse[i]) / (4 * ecart));
    hauteur[i] = borne((m.photo * vu + (1 - m.photo) * synth[i]) * (rainures ? 1 - .9 * rainures[i] : 1));
  }
  // Une rainure creuse davantage que le seul fil.
  const amplitude = rainures ? Math.max(m.relief, .004) : m.relief;

  const normale = new Uint8Array(n * 3), rugosite = new Uint8Array(n), occlusion = new Uint8Array(n), h8 = new Uint8Array(n);
  const voisinage = flouTore(hauteur, W, H, Math.max(2, Math.round(m.maille * ppm * .6)));
  const k = amplitude * ppm / 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const dx = (hauteur[y * W + (x + 1) % W] - hauteur[y * W + (x + W - 1) % W]) * k;
    // Les lignes de l'image descendent : +Y de la carte pointe vers le haut.
    const dy = (hauteur[((y + H - 1) % H) * W + x] - hauteur[((y + 1) % H) * W + x]) * k;
    const l = Math.hypot(dx, dy, 1);
    normale[i * 3] = Math.round((-dx / l * .5 + .5) * 255);
    normale[i * 3 + 1] = Math.round((-dy / l * .5 + .5) * 255);
    normale[i * 3 + 2] = Math.round((1 / l * .5 + .5) * 255);
    const creux = Math.max(0, voisinage[i] - hauteur[i]);
    occlusion[i] = Math.round(255 * borne(1 - creux * 1.6));
    rugosite[i] = Math.round(255 * borne(m.rugosite + (.5 - hauteur[i]) * .12));
    h8[i] = Math.round(255 * hauteur[i]);
    // Le grain synthétisé se voit aussi dans la couleur, à moyenne constante.
    const ton = 1 + m.teinte * (synth[i] - .5) * 2 - (rainures ? .25 * rainures[i] : 0);
    for (let c = 0; c < 3; c++) couleur[i * 3 + c] *= Math.max(0, ton);
  }
  const carte = data => ({ data, w: W, h: H });
  return { normale: carte(normale), rugosite: carte(rugosite), occlusion: carte(occlusion), hauteur: carte(h8), amplitude_m: amplitude };
}
