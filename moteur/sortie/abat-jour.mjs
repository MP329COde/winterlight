// Forme d'une suspension lue dans son masque : un câble étroit, puis l'abat-jour. S'il se resserre en bas, il est fermé (globe, boule tressée) ;
// s'il s'arrête à son plus large, c'est une cloche, que l'application possède déjà. Module pur.
import { cylindre, poser, sphere } from '../modele/formes.mjs';

// Rend { cable et haut (en largeurs d'abat-jour), profil: [[y, r]] de bas en haut, en parts de la hauteur et de la demi-largeur } ou null.
export function abatJour(masque) {
  const { w, plages: P } = masque, r = new Map(); for (let k = 0; k < P.length; k += 2) { const y = Math.floor(P[k] / w); r.set(y, (r.get(y) ?? 0) + P[k + 1]); }
  const y = [...r.keys()].sort((a, b) => a - b), l = y.map(v => r.get(v)), n = l.length, max = Math.max(...l); if (n < 12 || max < 12) return null;
  const large = l.indexOf(max); let haut = large; while (haut > 0 && l[haut - 1] > max * .3) haut--; const bas = l.slice(-2).reduce((a, b) => a + b) / 2; // les deux derniers rangs
  if (n - haut < 6 || bas > max * .75 || l.slice(large).length < (n - haut) * .2) return null;
  return { cable: haut / max, haut: (n - haut) / max, profil: Array.from({ length: 9 }, (_, i) => { const t = i / 8, k = Math.min(n - 1, Math.round(n - 1 - t * (n - 1 - haut))); return [t, i === 0 || i === 8 ? Math.min(l[k] / max, .55) : l[k] / max]; }) };
}
// Un brin : barre fine entre deux points.
function brin(a, b, e) {
  const d = b.map((v, i) => v - a[i]), L = Math.hypot(...d) || 1, u = d.map(v => v / L), p = Math.abs(u[1]) < .9 ? [0, 1, 0] : [1, 0, 0], x = [u[1] * p[2] - u[2] * p[1], u[2] * p[0] - u[0] * p[2], u[0] * p[1] - u[1] * p[0]], M = Math.hypot(...x), v = x.map(q => q / M), z = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const c = q => [0, 1, 2].map(i => { const t = 2 * Math.PI * i / 3; return q.map((s, k) => s + e * (Math.cos(t) * v[k] + Math.sin(t) * z[k])); }), A = c(a), B = c(b); return [0, 1, 2].flatMap(i => { const j = (i + 1) % 3; return [[A[i], A[j], B[j]], [A[i], B[j], B[i]]]; });
}
// Pièces d'une suspension fermée : câble, brins montants et cercles suivant le profil vu, ampoule visible au travers. l : largeur en mètres ; le bas est à y = 0.
export function suspendre({ l, couleur }, { cable, haut, profil }) {
  const H = l * haut, h = H + l * cable, R = l / 2, N = 28, pt = (i, [t, r]) => { const a = 2 * Math.PI * i / N; return [R * r * Math.cos(a), H * t, R * r * Math.sin(a)]; }, e = Math.max(.003, l * .011), brins = [];
  for (let i = 0; i < N; i++) for (let k = 0; k < profil.length; k++) { if (k + 1 < profil.length) brins.push(...brin(pt(i, profil[k]), pt(i, profil[k + 1]), e)); brins.push(...brin(pt(i, profil[k]), pt(i + 1, profil[k]), e * .8)); }
  const b = Math.min(l * .1, H * .2); return [{ triangles: brins, couleur, rugosite: .8 }, { triangles: [...brin([0, H * .6, 0], [0, h, 0], Math.max(.004, l * .012)), ...brin([0, H * .55, 0], [0, H * .75, 0], .018), ...brin([0, h - .02, 0], [0, h, 0], .05)], couleur: [32, 28, 26], rugosite: .6 }, { triangles: poser(sphere(b, b, b, 14), { position: [0, H * .5 - b, 0] }), couleur: [255, 214, 150], emission: 1 }];
}
// Une ampoule nue : fil jusqu'au plafond, douille, globe allumé. Le bas est à y = 0.
export const ampouleNue = (l, h) => { const r = l / 2; return [{ triangles: [...cylindre(Math.max(.004, l * .05), h - r * 4, 6).map(t => t.map(([x, y, z]) => [x, y + r * 4, z])), ...cylindre(r * .55, r * 2.2, 12).map(t => t.map(([x, y, z]) => [x, y + r * 1.8, z]))], couleur: [30, 27, 25], rugosite: .6 }, { triangles: sphere(r, r, r, 12), couleur: [255, 214, 150], emission: 1 }]; };
