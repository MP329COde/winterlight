// Une poutre de plafond court juste sous lui : sa silhouette, projetée sur le plan de sa face basse, donne sa place, son sens et sa longueur.
// La profondeur estimée, très bruitée au plafond, la placerait au-dessus de la dalle, où elle ne se voit plus. Module pur.
import { decompresser } from '../inventaire/masques.mjs';
import { percer } from './piece.mjs';

// etendue : [[x0, x1], …, [z0, z1]] de la pièce. Rend { x, y, z, l, h, p, lacet } (y : la base) ou null.
export function solive({ masque, vue, haut, etendue, epaisseur = .11 }) {
  const bits = decompresser(masque), { w, h } = masque, y = haut - epaisseur, pas = Math.max(1, Math.round(w / 500)), P = [], marge = .3;
  for (let v = 0; v < h; v += pas) for (let u = 0; u < w; u += pas) {
    if (!bits[v * w + u]) continue; const q = percer(vue, [u + .5, v + .5], 1, y);
    if (q && q[0] > etendue[0][0] - marge && q[0] < etendue[0][1] + marge && q[2] > etendue[2][0] - marge && q[2] < etendue[2][1] + marge) P.push([q[0], q[2]]);
  }
  if (P.length < 12) return null;
  const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cz = P.reduce((s, p) => s + p[1], 0) / P.length;
  let xx = 0, xz = 0, zz = 0; for (const [x, z] of P) { xx += (x - cx) ** 2; xz += (x - cx) * (z - cz); zz += (z - cz) ** 2; }
  const a = .5 * Math.atan2(2 * xz, xx - zz), dx = Math.cos(a), dz = Math.sin(a), rang = (l, k) => l[Math.min(l.length - 1, Math.floor(k * l.length))];
  const long = P.map(([x, z]) => (x - cx) * dx + (z - cz) * dz).sort((p, q) => p - q), travers = P.map(([x, z]) => -(x - cx) * dz + (z - cz) * dx).sort((p, q) => p - q);
  const d = rang(long, .02), f = rang(long, .98), l = f - d, p = Math.max(.07, Math.min(.2, rang(travers, .9) - rang(travers, .1))), t = (rang(travers, .5)), m = (d + f) / 2;
  if (!(l > .3) || l < p * 2) return null;
  return { x: cx + m * dx - t * dz, y, z: cz + m * dz + t * dx, l, h: epaisseur, p, lacet: Math.atan2(-dz, dx) * 180 / Math.PI };
}
