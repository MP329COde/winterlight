// La charpente d'un auvent de bois vu par dessous : des chevrons dans le sens de la pente et une panne à chaque bout, sous le pan.
// Sans eux, le dessous d'un toit n'est qu'une plaque sombre et lisse. Module pur ; positions en mètres.
import { repere } from '../modele/poteaux.mjs';

const versLin = v => { const x = v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; };
const versSrgb = x => 255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055);
// Un dessous de toit ne reçoit que l'ombre : sa teinte est rehaussée (en lumière linéaire) pour ne pas virer au noir.
export const rehausser = (c, k) => c.map(v => Math.round(Math.min(235, versSrgb(Math.min(1, versLin(v) * k)))));

const moins = (a, b) => a.map((v, k) => v - b[k]), plus = (a, b, t = 1) => a.map((v, k) => v + t * b[k]);
const point = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unite = a => { const n = Math.hypot(...a) || 1; return a.map(v => v / n); };

// Barre droite de a à b : largeur selon « cote », épaisseur sous la face d'appui (selon « bas »).
function poutre(a, b, cote, bas, large, haut) {
  const s = [a, b].flatMap(p => [plus(p, cote, -large / 2), plus(p, cote, large / 2), plus(plus(p, cote, large / 2), bas, haut), plus(plus(p, cote, -large / 2), bas, haut)]);
  const centre = [0, 1, 2].map(k => s.reduce((t, p) => t + p[k], 0) / 8);
  return [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].flatMap(f => [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]).map(f => {
    const [p, q, r] = f.map(i => s[i]); return point(croix(moins(q, p), moins(r, p)), moins(p, centre)) < 0 ? [p, r, q] : [p, q, r];
  });
}
// Segments de la droite u = valeur à l'intérieur du contour [u, v].
function coupes(contour, u) {
  const v = contour.flatMap(([a, b], i) => { const [c, d] = contour[(i + 1) % contour.length]; return (a > u) !== (c > u) ? [b + (d - b) * (u - a) / (c - a)] : []; }).sort((a, b) => a - b);
  return Array.from({ length: v.length >> 1 }, (_, i) => [v[2 * i], v[2 * i + 1]]);
}

// points : contour du pan. Rend { triangles, chevrons } ou null si le pan est trop petit (moins de 3 m²) ou presque vertical.
export function charpenteDessous(points, { pas = .65 } = {}) {
  if (points.length < 3) return null; const q = repere(points), n = q.n[1] < 0 ? q.n.map(v => -v) : q.n; if (n[1] < .5) return null;
  const o = q.centre, bas = n.map(v => -v);
  // Le sens de la pente ; sur un pan presque plat, la petite dimension du contour (les chevrons franchissent la portée courte).
  let pente = [-n[0] * n[1], 1 - n[1] * n[1], -n[2] * n[1]];
  if (Math.hypot(...pente) < .1) {
    let xx = 0, xz = 0, zz = 0; for (const p of points) { const x = p[0] - o[0], z = p[2] - o[2]; xx += x * x; xz += x * z; zz += z * z; }
    const t = .5 * Math.atan2(2 * xz, xx - zz) + Math.PI / 2; pente = [Math.cos(t), 0, Math.sin(t)]; pente = plus(pente, n, -point(pente, n));
  }
  const d = unite(pente), c = unite(croix(n, d)), uv = points.map(p => { const r = moins(p, o); return [point(r, c), point(r, d)]; });
  let aire = 0; for (let i = 0; i < uv.length; i++) { const [a, b] = uv[i], [e, f] = uv[(i + 1) % uv.length]; aire += a * f - e * b; } if (Math.abs(aire) / 2 < 3) return null;
  const us = uv.map(p => p[0]), vs = uv.map(p => p[1]), u0 = Math.min(...us), u1 = Math.max(...us), nb = Math.max(2, Math.round((u1 - u0) / pas)), en = (u, v) => plus(plus(o, c, u), d, v);
  const triangles = []; let chevrons = 0;
  for (let i = 0; i <= nb; i++) {
    const u = u0 + .08 + (u1 - u0 - .16) * i / nb;
    for (const [a, b] of coupes(uv, u)) if (b - a > .3) { triangles.push(...poutre(en(u, a + .02), en(u, b - .02), c, bas, .09, .12)); chevrons++; }
  }
  // Les pannes, en travers des chevrons et sous eux, près de chaque rive.
  const transposes = uv.map(([u, v]) => [v, u]), v0 = Math.min(...vs), v1 = Math.max(...vs);
  for (const v of [v0 + (v1 - v0) * .15, v1 - (v1 - v0) * .12]) for (const [a, b] of coupes(transposes, v)) if (b - a > .5) triangles.push(...poutre(plus(en(a + .03, v), bas, .12), plus(en(b - .03, v), bas, .12), d, bas, .14, .16));
  return chevrons ? { triangles, chevrons } : null;
}
