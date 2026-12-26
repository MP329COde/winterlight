// Voûte du ciel : le ciel de l'application n'a que trois teintes. Celle-ci ajoute ce que la photo montre en plus, nuages larges et couchant d'un seul côté.
// Rien n'est projeté : chaque case de la voûte (un demi-degré environ) reçoit la couleur moyenne du ciel dans sa direction ; les arbres et les fils
// n'y entrent pas, et ce qu'ils cachent est complété en douceur. Aux bords, la voûte rejoint le ciel de l'application.
import { avantAffichage, parts } from './ciel.mjs';

const lin = v => { const x = v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }, srgb = x => 255 * (x <= .0031308 ? 12.92 * Math.max(0, x) : 1.055 * Math.min(1, x) ** (1 / 2.4) - .055), rvb = h => [1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16)));
const PI = Math.PI;

// Pixels du ciel à plus de « marge » pixels de tout autre élément : un bord de branche n'est pas du ciel.
export function cielFranc({ w, h, plages }, marge) {
  const s = new Uint8Array(w * h), r = new Uint8Array(w * h); for (let k = 0; k < plages.length; k += 2) s.fill(1, plages[k], plages[k] + plages[k + 1]);
  // Deux passages, en lignes puis en colonnes ; le bord de l'image ne compte pas comme un obstacle.
  const passer = (src, dst, n, m, pas, saut) => { for (let j = 0; j < m; j++) { let vide = -1e9; const loin = new Int32Array(n); for (let i = 0; i < n; i++) { if (!src[j * saut + i * pas]) vide = i; loin[i] = i - vide; } vide = 1e9; for (let i = n - 1; i >= 0; i--) { if (!src[j * saut + i * pas]) vide = i; dst[j * saut + i * pas] = Math.min(loin[i], vide - i) > marge ? 1 : 0; } } };
  passer(s, r, w, h, 1, w); passer(r.slice(), r, h, w, w, 1); return r;
}
function flouter(v, W, H, n, sigma) {
  const R = Math.ceil(2.5 * sigma), g = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sigma * sigma))), un = (a, L, M, pas, saut) => { const b = new Float64Array(a.length); for (let m = 0; m < M; m++) for (let i = 0; i < L; i++) for (let k = -R; k <= R; k++) { const j = i + k; if (j < 0 || j >= L) continue; for (let c = 0; c < n; c++) b[(m * saut + i * pas) * n + c] += a[(m * saut + j * pas) * n + c] * g[k + R]; } return b; }; return un(un(v, W, H, 1, W), H, W, W, 1);
}

// horizon : { zenithColor, horizonColor, glowColor } du ciel de l'application ; pose : exposition ; contraste : celui de l'étalonnage. rayon en mètres : derrière les collines, en deçà de la portée de la caméra de l’application (200 m).
// Rend { image: { data, w, h }, triangles, uv, normales } autour de la caméra, ou null si la photo montre trop peu de ciel.
export function creerVoute({ photo, masque, vue, horizon, pose = 1, contraste = .9, chaleur = 0, rayon = 192, pas = .5 }) {
  const { w, h } = masque, franc = cielFranc(masque, Math.max(2, Math.round(w / 340))), lire = avantAffichage(contraste, chaleur), [Z, B, L] = [horizon.zenithColor, horizon.horizonColor, horizon.glowColor].map(rvb), dir = (x, y) => { const r = vue.rayon(x + .5, y + .5), n = Math.hypot(...r); return [Math.atan2(r[0], -r[2]), Math.asin(r[1] / n)]; };
  let n = 0; for (const v of franc) n += v; if (n < w * h * .01) return null;
  const milieu = dir(w / 2, h / 2)[0], tour = a => { a -= milieu; return a > PI ? a - 2 * PI : a < -PI ? a + 2 * PI : a; }; let a0 = 9, a1 = -9, e1 = 0; for (let y = 0; y < h; y += h - 1) for (let x = 0; x < w; x += 8) { const [a, e] = dir(x, y); a0 = Math.min(a0, tour(a)); a1 = Math.max(a1, tour(a)); e1 = Math.max(e1, e); }
  const bord = 12 * PI / 180, q = pas * PI / 180, e0 = -1.5 * PI / 180; a0 -= bord; a1 += bord; e1 = Math.min(1.45, e1 + bord); if (a1 - a0 > 5) return null; const W = Math.ceil((a1 - a0) / q), H = Math.ceil((e1 - e0) / q);
  const base = (i, j) => { const a = milieu + a0 + (i + .5) * q, e = e1 - (j + .5) * q, p = parts([Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]); return [0, 1, 2].map(k => p[0] * B[k] + p[1] * Z[k] + p[2] * L[k]); };
  // Écart entre la photo et le ciel de l'application, case par case ; poids : nombre de pixels lus.
  const v = new Float64Array(W * H * 4); for (let i = 0; i < franc.length; i++) { if (!franc[i]) continue; const x = i % w, [a, e] = dir(x, (i - x) / w), X = Math.floor((tour(a) - a0) / q), Y = Math.floor((e1 - e) / q); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const c = lire([0, 1, 2].map(k => photo.data[3 * i + k])), o = (Y * W + X) * 4; for (let k = 0; k < 3; k++) v[o + k] += c[k] / pose; v[o + 3]++; }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = (j * W + i) * 4, b = base(i, j); for (let k = 0; k < 3; k++) v[o + k] -= b[k] * v[o + 3]; }
  // Près des pixels lus, le détail ; plus loin, une moyenne de plus en plus large, qui s'éteint vers le ciel de l'application.
  const flous = [1, 3, 9].map(s => flouter(v, W, H, 4, s)), plein = (q / (vue.rayon ? Math.abs(dir(w / 2 + 1, h / 2)[0] - dir(w / 2, h / 2)[0]) : q)) ** 2, data = new Uint8Array(W * H * 3);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const o = (j * W + i) * 4, d = [0, 0, 0]; let reste = 1; for (const [t, f] of flous.entries()) { const m = f[o + 3], g = reste * Math.min(1, m / (plein * [2, 6, 12][t])); if (m > 0) for (let k = 0; k < 3; k++) d[k] += g * f[o + k] / m; reste -= g; }
    const fin = Math.min(1, i / 8, (W - 1 - i) / 8, j / 8), b = base(i, j); for (let k = 0; k < 3; k++) data[(j * W + i) * 3 + k] = Math.round(srgb(b[k] + d[k] * fin));
  }
  const nx = Math.max(8, Math.round((a1 - a0) / .06)), ny = Math.max(6, Math.round((e1 - e0) / .06)), p = (i, j) => { const a = milieu + a0 + (a1 - a0) * i / nx, e = e1 + (e0 - e1) * j / ny; return [Math.sin(a) * Math.cos(e) * rayon, Math.sin(e) * rayon, -Math.cos(a) * Math.cos(e) * rayon]; }, t = (i, j) => [i / nx, j / ny], triangles = [], uv = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (const c of [[[i, j], [i, j + 1], [i + 1, j]], [[i + 1, j], [i, j + 1], [i + 1, j + 1]]]) { triangles.push(c.map(([x, y]) => p(x, y))); uv.push(c.map(([x, y]) => t(x, y))); }
  return { image: { data, w: W, h: H }, triangles, uv };
}
