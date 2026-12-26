// Formes 3D de base, en triangles [[x,y,z],[x,y,z],[x,y,z]] tournés vers l'extérieur. Module pur.
// Chaque forme est posée en y = 0 et centrée en x et z.
const moins = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scal = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const aire2 = t => Math.hypot(...croix(moins(t[1], t[0]), moins(t[2], t[0])));

// Forme convexe : chaque triangle est retourné s'il regarde vers le centre ; les triangles plats partent.
function convexe(tris, c) {
  return tris.filter(t => aire2(t) > 1e-12).map(t => scal(croix(moins(t[1], t[0]), moins(t[2], t[0])), moins([0, 1, 2].map(k => (t[0][k] + t[1][k] + t[2][k]) / 3), c)) < 0 ? [t[0], t[2], t[1]] : t);
}
const quad = (a, b, c, d) => [[a, b, c], [a, c, d]];

export function pave(l, h, p) {
  const s = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [(i & 1 ? .5 : -.5) * l, i & 2 ? h : 0, (i & 4 ? .5 : -.5) * p]);
  return convexe([[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]].flatMap(f => quad(...f.map(i => s[i]))), [0, h / 2, 0]);
}

export function cylindre(rayon, h, n = 16, rayonHaut = rayon) {
  const cercle = (r, y) => Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * i / n; return [r * Math.cos(a), y, r * Math.sin(a)]; }), bas = cercle(rayon, 0), haut = cercle(rayonHaut, h), t = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; t.push(...quad(bas[i], bas[j], haut[j], haut[i]), [bas[i], bas[j], [0, 0, 0]], [haut[i], haut[j], [0, h, 0]]); }
  return convexe(t, [0, h * .4, 0]);
}

export function sphere(rx, ry, rz, n = 12) {
  const m = Math.max(4, Math.round(n / 2)), pt = (i, j) => { const a = 2 * Math.PI * (j % n) / n, b = Math.PI * i / m; return [rx * Math.sin(b) * Math.cos(a), ry - ry * Math.cos(b), rz * Math.sin(b) * Math.sin(a)]; }, t = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) t.push(...quad(pt(i, j), pt(i, j + 1), pt(i + 1, j + 1), pt(i + 1, j)));
  return convexe(t, [0, ry, 0]);
}

// Coussin debout : gonflé au centre, pincé au bord, coins un peu tirés.
export function coussin(l, h, e, n = 8) {
  const pt = (i, j, c) => { const u = 2 * i / n - 1, v = 2 * j / n - 1, b = Math.sqrt(Math.max(0, (1 - u ** 4) * (1 - v ** 4))), creux = 1 - .06 * (1 - Math.min(1, Math.abs(u * v)) ** .5); return [u * l / 2 * (Math.abs(u) === 1 && Math.abs(v) < 1 ? creux : 1), h / 2 + v * h / 2 * (Math.abs(v) === 1 && Math.abs(u) < 1 ? creux : 1), c * e / 2 * (b + .02 * (b > 0 ? 1 : 0))]; }, t = [];
  for (const c of [1, -1]) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const f = quad(pt(i, j, c), pt(i + 1, j, c), pt(i + 1, j + 1, c), pt(i, j + 1, c)); t.push(...(c > 0 ? f : f.map(x => [x[0], x[2], x[1]]))); }
  const max = Math.max(...t.flat().map(p => p[2])); return t.map(x => x.map(p => [p[0], p[1], p[2] / max * e / 2])).filter(x => aire2(x) > 1e-12);
}

// Pavé aux arêtes rondes, posé en y = 0 : rembourrage, accoudoir, matelas. r : rayon des arêtes.
export function arrondi(l, h, p, r, n = 3) {
  const D = [l / 2, h / 2, p / 2], q = Math.min(r, ...D.map(d => d * .98)), t = [], pas = d => [...Array.from({ length: n }, (_, i) => -d + q * i / n), -d + q, d - q, ...Array.from({ length: n }, (_, i) => d - q + q * (i + 1) / n)];
  const pt = c => { const i = c.map((v, k) => Math.max(q - D[k], Math.min(D[k] - q, v))), e = c.map((v, k) => v - i[k]), L = Math.hypot(...e) || 1; return i.map((v, k) => v + e[k] / L * q + (k === 1 ? D[1] : 0)); };
  for (const a of [0, 1, 2]) for (const s of [-1, 1]) { const u = (a + 1) % 3, v = (a + 2) % 3, U = pas(D[u]), V = pas(D[v]), c = (i, j) => { const o = [0, 0, 0]; o[a] = s * D[a]; o[u] = U[i]; o[v] = V[j]; return pt(o); };
    for (let i = 0; i + 1 < U.length; i++) for (let j = 0; j + 1 < V.length; j++) { const f = quad(c(i, j), c(i + 1, j), c(i + 1, j + 1), c(i, j + 1)); t.push(...(s > 0 ? f : f.map(x => [x[0], x[2], x[1]]))); } }
  return t.filter(x => aire2(x) > 1e-12);
}

// Échelle, roulis (z), inclinaison (x), lacet (y), puis déplacement. Angles en degrés.
export function poser(triangles, { position = [0, 0, 0], lacet = 0, inclinaison = 0, roulis = 0, echelle = [1, 1, 1] } = {}) {
  const [cl, sl, ci, si, cr, sr] = [lacet, inclinaison, roulis].flatMap(a => [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]), miroir = echelle[0] * echelle[1] * echelle[2] < 0;
  const f = ([x, y, z]) => { x *= echelle[0]; y *= echelle[1]; z *= echelle[2]; [x, y] = [cr * x - sr * y, sr * x + cr * y]; [y, z] = [ci * y - si * z, si * y + ci * z]; [x, z] = [cl * x + sl * z, -sl * x + cl * z]; return [x + position[0], y + position[1], z + position[2]]; };
  return triangles.map(t => { const r = t.map(f); return miroir ? [r[0], r[2], r[1]] : r; });
}

export function boiteDe(triangles) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const t of triangles) for (const p of t) for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
  return { min, max };
}
export const volume = triangles => triangles.reduce((s, [a, b, c]) => s + scal(a, croix(b, c)) / 6, 0);
