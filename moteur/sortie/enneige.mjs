// Dehors sous la neige : un toit presque blanc sur la photo porte une couche épaisse, et une rambarde de bois des poteaux coiffés de neige. Module pur.
import { pave, poser } from '../modele/formes.mjs';

// part : part claire du toit sur la photo (0 à 1). Rend l'épaisseur de neige en mètres, ou null si la neige ne le couvre pas presque entier.
export function neigeEpaisse(part) { return part !== null && part >= .6 ? Math.round(Math.min(.24, .12 + .15 * part) * 100) / 100 : null; }
// La teinte d'une rambarde est-elle celle du bois (plus rouge que bleue), et non d'un métal noir ?
export const boisVu = ([r, , b]) => r - b > 12;
// pts : tracé de la main courante, à son pied (mètres) ; h : sa hauteur. Poteaux aux bouts et tous les 1,8 m environ, coiffe comprise à la hauteur de la main courante : plus haut, le garde-corps paraîtrait plus grand que sur la photo.
export function poteauxEnneiges(pts, h, couleur, { pas = 1.8, large = .16, depasse = -.1 } = {}) {
  const longueurs = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[2] - pts[i][2])), L = longueurs.reduce((s, v) => s + v, 0), n = Math.max(1, Math.round(L / pas));
  const au = d => { let i = 0; while (i < longueurs.length - 1 && d > longueurs[i]) d -= longueurs[i++]; const t = longueurs[i] ? d / longueurs[i] : 0; return pts[i].map((v, k) => v + (pts[i + 1][k] - v) * t); };
  const places = Array.from({ length: n + 1 }, (_, i) => au(L * i / n)), H = h + depasse;
  return [{ couleur, rugosite: .8, triangles: places.flatMap(p => poser(pave(large, H, large), { position: p })) },
    { couleur: [228, 235, 248], rugosite: .95, triangles: places.flatMap(p => poser(pave(large * 1.2, .1, large * 1.2), { position: [p[0], p[1] + H, p[2]] })) }];
}
// Une couronne plus haute que large porte un ruban qui pend : l'anneau, large comme la boîte vue, est en haut de celle-ci.
export const couronnePendue = (h, l) => ({ monte: h - Math.min(h, l * 1.1) / 2 });
