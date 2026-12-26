// Le relief de la neige lu sur la photo : sous la lumière douce du ciel, un creux est plus sombre que la neige qui l'entoure et une
// bosse plus claire. Seule la forme est reprise (traces de pas, congères) ; aucune image n'est posée sur le sol. Module pur.
import { decompresser } from '../inventaire/masques.mjs';

// Moyenne glissante d'un champ, pondérée par le masque : ce qui n'est pas de la neige ne compte pas.
function flou(v, p, w, h, r) {
  const passe = (src, n, m, pas, saut) => { const out = new Float32Array(src.length); for (let j = 0; j < m; j++) { const o = j * saut; let s = 0; for (let i = 0; i < Math.min(n, r); i++) s += src[o + i * pas]; for (let i = 0; i < n; i++) { if (i + r < n) s += src[o + (i + r) * pas]; if (i - r - 1 >= 0) s -= src[o + (i - r - 1) * pas]; out[o + i * pas] = s; } } return out; };
  const deux = src => passe(passe(src, w, h, 1, w), h, w, w, 1), a = deux(Float32Array.from(v, (x, i) => x * p[i])), b = deux(p); return { moyenne: a.map((x, i) => b[i] > .5 ? x / b[i] : 0), poids: b };
}

const lineaire = v => ((v / 255 + .055) / 1.055) ** 2.4;
// Teinte des ombres de la neige : en lumière linéaire, ce que chaque couleur perd entre la neige moyenne et la neige à l'ombre,
// rapporté à ce que perd la clarté. Trois exposants à appliquer à un assombrissement : le bleu résiste, jamais l'inverse.
function teinteOmbres(photo, v, p, w, h, pas) {
  const tri = v.filter((_, i) => p[i]).sort(), q = k => tri[Math.floor(k * (tri.length - 1))], somme = [[0, 0, 0, 0], [0, 0, 0, 0]], bornes = [[q(.08), q(.3)], [q(.45), q(.65)]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!p[i]) continue; const b = bornes.findIndex(([a, z]) => v[i] >= a && v[i] <= z); if (b < 0) continue; const o = 3 * (y * pas * photo.width + x * pas); for (let c = 0; c < 3; c++) somme[b][c] += lineaire(photo.data[o + c]); somme[b][3]++; }
  if (!somme[0][3] || !somme[1][3]) return [1, 1, 1];
  const perte = [0, 1, 2].map(c => Math.log(Math.max(1e-4, somme[0][c] / somme[0][3]) / Math.max(1e-4, somme[1][c] / somme[1][3]))), L = .3 * perte[0] + .59 * perte[1] + .11 * perte[2];
  if (!(L < -.05)) return [1, 1, 1];
  const k = perte.map(x => x / L / (perte[1] / L || 1)); return [Math.max(1, Math.min(1.12, k[0])), 1, Math.max(.82, Math.min(1, k[2]))];
}

// photo { width, height, data }, masques : ceux de la neige. Rend { u, v } → écart de clarté (−1 à 1) et part de neige vue, ou null.
export function clarteLocale(photo, masques, { pas = 2 } = {}) {
  const W = photo.width, H = photo.height, w = Math.floor(W / pas), h = Math.floor(H / pas), p = new Float32Array(w * h), v = new Float32Array(w * h), bits = masques.map(m => ({ m, b: decompresser(m) })); let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!bits.some(({ m, b }) => b[Math.floor((y + .5) / h * m.h) * m.w + Math.floor((x + .5) / w * m.w)])) continue; let s = 0;
    for (let j = 0; j < pas; j++) for (let i = 0; i < pas; i++) { const k = 3 * ((y * pas + j) * W + x * pas + i); s += .3 * photo.data[k] + .59 * photo.data[k + 1] + .11 * photo.data[k + 2]; }
    p[y * w + x] = 1; v[y * w + x] = Math.log(Math.max(8, s / pas / pas)); n++;
  }
  if (n < w * h * .01) return null;
  // Le bord d'un masque mêle la neige à ce qui la touche : il est écarté.
  const plein = flou(p, new Float32Array(w * h).fill(1), w, h, 2).moyenne; for (let i = 0; i < p.length; i++) if (plein[i] < .98) p[i] = 0;
  const fin = flou(v, p, w, h, 1), large = flou(v, p, w, h, Math.max(6, Math.round(w * .022))), d = fin.moyenne.map((x, i) => p[i] ? x - large.moyenne[i] : 0);
  // La teinte générale autour d'un point, contre celle de toute la neige : moyenne large, sans aucun détail de la photo.
  const vaste = flou(v, p, w, h, Math.max(8, Math.round(w * .03))), tri = v.filter((_, i) => p[i]).sort(), milieu = tri[Math.floor(tri.length * .6)] ?? 0;
  const ton = (x, y) => { const i = Math.floor(x / pas), j = Math.floor(y / pas); if (i < 0 || j < 0 || i >= w || j >= h || vaste.poids[j * w + i] < 4) return null; return vaste.moyenne[j * w + i] - milieu; };
  const froid = teinteOmbres(photo, v, p, w, h, pas);
  return Object.assign((x, y) => { const a = x / pas - .5, b = y / pas - .5, i = Math.floor(a), j = Math.floor(b); if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return null; const f = a - i, g = b - j, k = j * w + i, q = [[k, (1 - f) * (1 - g)], [k + 1, f * (1 - g)], [k + w, (1 - f) * g], [k + w + 1, f * g]]; let s = 0, t = 0; for (const [c, e] of q) if (p[c]) { s += d[c] * e; t += e; } return t > 0 ? { ecart: Math.max(-1, Math.min(1, s / t)), part: t } : null; }, { ton, froid });
}

// Hauteur à ajouter au sol en (x, y = −z). Un écart de clarté de 20 % vaut environ 7 cm ; au loin, un pixel couvre trop de sol et le relief s'efface.
export function reliefNeige({ photo, masques, vue, metre, force = .36, max = .11 }) {
  const lire = clarteLocale(photo, masques); if (!lire) return null;
  // La clarté d'une photo suit à peu près la racine de la lumière : l'écart est doublé. Plus clair que la neige ordinaire, c'est une lampe, pas la neige.
  const ton = (x, y) => { const q = y > .3 ? vue.pixel([x, -1, -y]) : null, t = q && lire.ton(q[0], q[1]); return t === null || t === undefined ? 1 : Math.max(.3, Math.min(1.06, Math.exp(t * 2))); };
  return Object.assign((x, y) => { const q = y > .3 ? vue.pixel([x, -1, -y]) : null, r = q && lire(q[0], q[1]); if (!r) return 0; const loin = Math.hypot(x, y) / metre; return Math.max(-max, Math.min(max, r.ecart * force)) * r.part * Math.max(0, Math.min(1, (34 - loin) / 16)) * metre; }, { ton, froid: lire.froid });
}

// Chemin dans la neige (vu sur la photo), un peu creusé. degage (0 à 1) : sa part de sol mis à nu, lue sur sa couleur. Déblayé, il est plus
// profond et bordé de bourrelets épais et irréguliers là où la pelle a rejeté la neige ; seulement tassé, il reste une trace sans bords.
// La distance au chemin est mesurée au sol, en mètres, pour que les bords gardent leur largeur de près comme de loin.
export function alleeNeige({ masques, vue, metre, degage = 1, creux = .02 + .025 * degage, bord = .09 * degage, large = .55 }) {
  const bits = masques.map(m => ({ m, b: decompresser(m) })), pas = .08, X = 18, Y = 34, nx = Math.round(2 * X / pas), ny = Math.round(Y / pas);
  const dans = new Uint8Array(nx * ny); let n = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = vue.pixel([(-X + (i + .5) * pas) * metre, -1, -(j + .5) * pas * metre]); if (!q) continue;
    if (bits.some(({ m, b }) => q[0] >= 0 && q[1] >= 0 && q[0] < m.w && q[1] < m.h && b[Math.floor(q[1]) * m.w + Math.floor(q[0])])) { dans[j * nx + i] = 1; n++; }
  }
  if (n < 1 / (pas * pas)) return null; // moins d'un mètre carré : pas un chemin
  const distance = vers => { const d = Float32Array.from(dans, v => v === vers ? 0 : 1e6), diag = Math.SQRT2, voir = (k, i, j, di, dj, c) => { const a = i + di, b = j + dj; if (a >= 0 && a < nx && b >= 0 && b < ny && d[b * nx + a] + c < d[k]) d[k] = d[b * nx + a] + c; };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; voir(k, i, j, -1, 0, 1); voir(k, i, j, 0, -1, 1); voir(k, i, j, -1, -1, diag); voir(k, i, j, 1, -1, diag); }
    for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { const k = j * nx + i; voir(k, i, j, 1, 0, 1); voir(k, i, j, 0, 1, 1); voir(k, i, j, 1, 1, diag); voir(k, i, j, -1, 1, diag); }
    return d; };
  const hors = distance(1), dedans = distance(0), signee = Float32Array.from(dans, (v, k) => (v ? -dedans[k] : hors[k]) * pas);
  // Distance signée en mètres, interpolée : négative sur le chemin.
  const lue = (x, y) => { const a = (x / metre + X) / pas - .5, b = y / metre / pas - .5, i = Math.floor(a), j = Math.floor(b); if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return 9; const f = a - i, g = b - j, k = j * nx + i; return (signee[k] * (1 - f) + signee[k + 1] * f) * (1 - g) + (signee[k + nx] * (1 - f) + signee[k + nx + 1] * f) * g; };
  const lisse = t => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
  // Des mottes : deux ondes croisées, pour un bourrelet qui n'a jamais deux fois la même épaisseur.
  const motte = (x, y) => { const a = x / metre, b = y / metre; return .5 * Math.sin(7.3 * a + 2.1 * Math.sin(3.7 * b)) * Math.sin(6.1 * b + 1.7 * Math.sin(4.3 * a)) + .5 * Math.sin(2.9 * a + 3.3 * b); };
  const sur = (x, y) => 1 - lisse(lue(x, y) / .16 + .5);
  return { sur, motte, hauteur: (x, y) => { const d = lue(x, y), t = d / large; return metre * (-creux * sur(x, y) + (t > 0 && t < 1 ? bord * Math.sin(Math.PI * Math.sqrt(t)) * (1 + .45 * motte(x, y)) : 0)); } };
}

// Part de sol mis à nu d'un chemin : de la pierre ou de la terre est plus chaude que la neige qui l'entoure, de la neige tassée non.
export function cheminDegage(chemin, neige) { const chaud = c => (c[0] - c[2]) / Math.max(1, c[0], c[2]); return Math.max(0, Math.min(1, (chaud(chemin) - chaud(neige) - .08) / .2)); }
