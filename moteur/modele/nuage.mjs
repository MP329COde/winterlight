// Des distances relatives d'un réseau de mesure à un nuage de points dans les axes du bâtiment.
// Unité : la hauteur de la caméra au-dessus du sol vaut 1, le sol est à y = 0. Module pur.
//
// Le réseau se trompe de façon régulière (sa focale n'est pas la nôtre). Sur un sol plat, la distance exacte de
// chaque pixel est connue : on y lit la correction, une droite, appliquée ensuite à toute la photo.
import { axes, focale } from '../mesures/camera.mjs';
import { decompresser } from '../inventaire/masques.mjs';

export const mediane = l => { const t = l.slice().sort((a, b) => a - b); return t.length ? t[t.length >> 1] : NaN; };
export const centile = (l, p) => { const t = l.slice().sort((a, b) => a - b); return t.length ? t[Math.min(t.length - 1, Math.floor(p * t.length))] : NaN; };

// Rayon d'un pixel dans les axes du bâtiment, tel que rayon × distance = point (distance comptée le long du regard).
export function viseur(camera, largeur, hauteur) {
  const A = axes(camera), f = focale(camera.champ, hauteur);
  return {
    rayon(u, v) { const x = (u - largeur / 2) / f, y = (hauteur / 2 - v) / f; return A.map(a => a[0] * x + a[1] * y - a[2]); },
    // Point du bâtiment (caméra à l'origine) → pixel, ou null derrière la caméra.
    pixel([X, Y, Z]) { const p = [0, 1, 2].map(k => X * A[0][k] + Y * A[1][k] + Z * A[2][k]); return p[2] > -1e-4 ? null : [largeur / 2 - f * p[0] / p[2], hauteur / 2 + f * p[1] / p[2]]; }
  };
}

const SOLS = { dedans: ['sol'], dehors: ['terrain', 'neige au sol', 'chemin', 'herbe'] };

// inventaire : { elements, masques } ; profondeur : { width, height, depth }.
export function creerNuage({ camera, largeur: W, hauteur: H, inventaire, profondeur, lieu }) {
  const { width: w, height: h, depth } = profondeur, vue = viseur(camera, W, H), rayons = new Array(w * h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) rayons[i] = vue.rayon((x + .5) / w * W, (y + .5) / h * H);
  // Cellules entièrement dans l'élément : au bord, le réseau mélange l'objet et son fond.
  const cellules = new Map(), dans = id => {
    if (cellules.has(id)) return cellules.get(id);
    const bits = decompresser(inventaire.masques[id]), m = new Uint8Array(w * h), l = [], large = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = bits[Math.floor((y + .5) / h * H) * W + Math.floor((x + .5) / w * W)];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!m[i] || !(depth[i] > 0)) continue; large.push(i); if (x && y && x < w - 1 && y < h - 1 && m[i - 1] && m[i + 1] && m[i - w] && m[i + w]) l.push(i); }
    const r = l.length >= 12 ? l : large; cellules.set(id, r); return r;
  };
  const etalon = etalonner(inventaire.elements.filter(e => SOLS[lieu].includes(e.type) && !e.vu_par_vitre).flatMap(e => dans(e.id)), rayons, depth);
  // Correction douce apprise sur les surfaces sûres : elle varie avec la place dans l'image et la distance.
  let poids = null; const brute = i => etalon.a + etalon.b * depth[i];
  const traits = i => { const u = (i % w) / w - .5, v = Math.floor(i / w) / h - .5; return [1, u, v, u * v, v * v, Math.log(brute(i))]; };
  const distance = i => poids ? brute(i) * Math.exp(traits(i).reduce((s, t, k) => s + t * poids[k], 0)) : brute(i);
  return {
    etalon, vue, w, h, dans, distance,
    // surfaces : [{ id, axe, valeur }] dont le plan est sûr. Retourne l'écart moyen restant sur ces surfaces.
    recaler(surfaces) {
      const X = [], Y = []; poids = null;
      for (const s of surfaces) { const l = dans(s.id), pas = Math.max(1, Math.ceil(l.length / 400)); for (let k = 0; k < l.length; k += pas) { const i = l[k], o = s.axe === 1 ? 1 : 0, exact = (s.valeur - o) / rayons[i][s.axe], r = exact / brute(i); if (r > .6 && r < 1.7) { X.push(traits(i)); Y.push(Math.log(r)); } } }
      if (X.length < 50) return null;
      let f = X.map(() => 1), p;
      for (let t = 0; t < 6; t++) { p = moindresCarres(X, Y, f, 2); const e = X.map((x, i) => Math.abs(Y[i] - x.reduce((a, v, k) => a + v * p[k], 0))), m = Math.max(.004, mediane(e)); f = e.map(v => v < 2 * m ? 1 : 2 * m / v); }
      poids = p; return mediane(X.map((x, i) => Math.abs(Y[i] - x.reduce((a, v, k) => a + v * p[k], 0))));
    },
    // Point du réseau au pixel (u, v) de la photo, pour un élément trop petit pour couvrir une cellule entière.
    au: (u, v) => { const x = Math.min(w - 1, Math.max(0, Math.floor(u / W * w))), y = Math.min(h - 1, Math.max(0, Math.floor(v / H * h))), i = y * w + x; if (!(depth[i] > 0)) return null; const d = distance(i), r = rayons[i]; return [r[0] * d, r[1] * d + 1, r[2] * d]; },
    // Points d'un élément, sol à y = 0, caméra à y = 1.
    points: id => dans(id).map(i => { const d = distance(i), r = rayons[i]; return [r[0] * d, r[1] * d + 1, r[2] * d]; })
  };
}

// a + b × profondeur = distance exacte sur le sol (hauteur de caméra = 1). Droite de Theil-Sen, insensible aux
// objets oubliés sur le sol. Sans sol visible ou si la correction est absurde : une simple échelle.
export function etalonner(cellules, rayons, depth) {
  let l = cellules.filter(i => rayons[i][1] < -.04).map(i => [depth[i], -1 / rayons[i][1]]);
  if (l.length < 60) return { a: 0, b: 1 / (mediane(Array.from(depth).filter(v => v > 0)) || 1), sol: false, ecart: null };
  // Le sol principal : la hauteur la plus fréquente, pour écarter une marche ou un ponton.
  const echelle = mediane(l.map(([d, e]) => e / d)); l = l.filter(([d, e]) => Math.abs(e / d / echelle - 1) < .22);
  l.sort((a, b) => a[0] - b[0]); const n = l.length, pas = Math.max(1, Math.floor(n / 600)), t = l.filter((_, i) => i % pas === 0), pentes = [];
  for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j += 3) if (t[j][0] > t[i][0] * 1.08) pentes.push((t[j][1] - t[i][1]) / (t[j][0] - t[i][0]));
  let b = pentes.length > 200 ? mediane(pentes) : echelle, a = mediane(l.map(([d, e]) => e - b * d));
  if (b < echelle * .55 || b > echelle * 1.6) { b = echelle; a = 0; }
  return { a, b, sol: true, ecart: mediane(l.map(([d, e]) => Math.abs((a + b * d) / e - 1))) };
}

// Moindres carrés pondérés, freinés (ridge) : sans exemple dans un coin de l'image, la correction y reste faible.
function moindresCarres(X, Y, f, frein) {
  const n = X[0].length, M = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) => j === i ? frein : 0));
  X.forEach((x, k) => { for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] += f[k] * x[i] * x[j]; M[i][n] += f[k] * x[i] * Y[k]; } });
  for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; for (let r = 0; r < n; r++) if (r !== i) { const q = M[r][i] / M[i][i]; for (let j = i; j <= n; j++) M[r][j] -= q * M[i][j]; } }
  return M.map((r, i) => r[n] / r[i]);
}

// Plan de moindre écart, insensible aux points étrangers : { normale, centre, ecart, part }.
export function plan(points, tours = 7) {
  let p = points; if (p.length < 8) return null;
  let n, o, r;
  for (let k = 0; k < tours; k++) {
    o = [0, 1, 2].map(i => p.reduce((s, x) => s + x[i], 0) / p.length);
    const m = [0, 1, 2].map(i => [0, 1, 2].map(j => p.reduce((s, x) => s + (x[i] - o[i]) * (x[j] - o[j]), 0) / p.length));
    n = plusPetitAxe(m); r = p.map(x => Math.abs(n[0] * (x[0] - o[0]) + n[1] * (x[1] - o[1]) + n[2] * (x[2] - o[2])));
    const seuil = Math.max(.008, 2.5 * mediane(r)), garde = p.filter((_, i) => r[i] <= seuil);
    if (garde.length === p.length || garde.length < 8) break; p = garde;
  }
  return { normale: n, centre: o, ecart: mediane(r), part: p.length / points.length, points: p };
}
// Rotation de Jacobi d'une matrice symétrique 3×3, puis l'axe de plus faible étendue.
function plusPetitAxe(m) {
  const a = m.map(r => r.slice()), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let t = 0; t < 30; t++) {
    let p = 0, q = 1; for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) if (Math.abs(a[i][j]) > Math.abs(a[p][q])) [p, q] = [i, j];
    if (Math.abs(a[p][q]) < 1e-14) break;
    const th = .5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]), c = Math.cos(th), s = Math.sin(th);
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
  }
  const i = [0, 1, 2].sort((x, y) => a[x][x] - a[y][y])[0]; return [v[0][i], v[1][i], v[2][i]];
}
