// Charpente apparente : une poutre vue en biais (chevron, arbalétrier, poinçon) est une barre droite d'un bout à l'autre de sa silhouette.
// Chaque bout est posé où son regard rencontre d'abord l'enveloppe de la pièce (plafond ou mur) : la barre s'incline d'elle-même
// et retombe exactement sur la photo. Repère : sol à 0, caméra en (0, 1, 0). Module pur.
import { decompresser } from '../inventaire/masques.mjs';

const moins = (a, b) => a.map((v, k) => v - b[k]), croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unite = a => { const n = Math.hypot(...a) || 1; return a.map(v => v / n); }, rang = (l, k) => l[Math.min(l.length - 1, Math.floor(k * l.length))];

// Axe d'un masque allongé, en pixels : { a, b, large } ; null s'il est trapu (au moins quatre fois plus long que large).
export function axeDuMasque(masque, elance = 4) {
  const bits = decompresser(masque), { w, h } = masque, pas = Math.max(1, Math.round(w / 700)), P = [];
  for (let v = 0; v < h; v += pas) for (let u = 0; u < w; u += pas) if (bits[v * w + u]) P.push([u + .5, v + .5]);
  if (P.length < 12) return null;
  const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cy = P.reduce((s, p) => s + p[1], 0) / P.length;
  let xx = 0, xy = 0, yy = 0; for (const [x, y] of P) { xx += (x - cx) ** 2; xy += (x - cx) * (y - cy); yy += (y - cy) ** 2; }
  const t = .5 * Math.atan2(2 * xy, xx - yy), d = [Math.cos(t), Math.sin(t)];
  const long = P.map(([x, y]) => (x - cx) * d[0] + (y - cy) * d[1]).sort((p, q) => p - q), travers = P.map(([x, y]) => -(x - cx) * d[1] + (y - cy) * d[0]).sort((p, q) => p - q);
  const de = rang(long, .01), a_ = rang(long, .99), large = rang(travers, .92) - rang(travers, .08), m = rang(travers, .5);
  if (!(a_ - de >= elance * Math.max(1, large))) return null;
  const point = s => [cx + s * d[0] - m * d[1], cy + s * d[1] + m * d[0]];
  return { a: point(de), b: point(a_), large };
}

// Distance (en multiples du rayon) à la première face de la pièce : plafond, fond, côtés. etendue : [[x0, x1], _, [z0, z1]].
export function toucher(r, { haut, etendue, comble = null }) {
  const l = [];
  // Sous les toits, le plafond est fait de deux pans : y = faîte − pente × |x − axe|.
  if (comble) for (const s of [-1, 1]) { const d = r[1] + comble.pente * s * r[0]; if (d > 1e-6) l.push((comble.faite + comble.pente * s * comble.axe - 1) / d); }
  else if (r[1] > 1e-6) l.push((haut - 1) / r[1]);
  if (r[0] > 1e-6) l.push(etendue[0][1] / r[0]); else if (r[0] < -1e-6) l.push(etendue[0][0] / r[0]);
  if (r[2] < -1e-6) l.push(etendue[2][0] / r[2]);
  const t = Math.min(...l.filter(v => v > 0)); return Number.isFinite(t) ? t : null;
}

// Rend { bouts: [p, q], large, triangles } ou null.
// metre : unités par mètre (ne sert qu'à borner l'épaisseur).
export function chevron({ masque, vue, haut, etendue, comble = null, metre = .55 }) {
  const axe = axeDuMasque(masque); if (!axe) return null;
  const focale = 1 / (() => { const u = masque.w / 2, v = masque.h / 2, a = unite(vue.rayon(u, v)), b = unite(vue.rayon(u + 1, v)); return Math.hypot(...moins(a, b)); })();
  const bout = px => {
    const r = vue.rayon(...px), t = toucher(r, { haut, etendue, comble }); if (t === null) return null;
    const loin = t * Math.hypot(...r), large = Math.max(.06 * metre, Math.min(.35 * metre, axe.large * loin / focale)), k = Math.max(.1, loin - large / 2) / loin * t;
    return { p: [r[0] * k, 1 + r[1] * k, r[2] * k], large: Math.max(.06 * metre, Math.min(.35 * metre, axe.large * k * Math.hypot(...r) / focale)) };
  };
  const A = bout(axe.a), B = bout(axe.b); if (!A || !B) return null;
  const dir = unite(moins(B.p, A.p));
  // À plat (moins de 15°), c'est une poutre ordinaire : la boîte posée sous le plafond la rend mieux, et les lames ne la couvrent pas.
  if (!comble && Math.abs(dir[1]) < .26) return null;
  const coins = ({ p, large }) => { const e = unite(croix(dir, moins(p, [0, 1, 0]))), f = unite(croix(dir, e)), d = large / 2; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => p.map((v, k) => v + d * (i * e[k] + j * f[k]))); };
  const s = [...coins(A), ...coins(B)], centre = [0, 1, 2].map(k => s.reduce((n, p) => n + p[k], 0) / 8);
  const triangles = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].flatMap(f => [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]).map(f => {
    const [a, b, c] = f.map(i => s[i]), n = croix(moins(b, a), moins(c, a));
    return n.reduce((t, v, k) => t + v * (a[k] - centre[k]), 0) < 0 ? [a, c, b] : [a, b, c];
  });
  return { bouts: [A.p, B.p], large: (A.large + B.large) / 2, triangles };
}
