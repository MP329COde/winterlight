// Livre et assiette : la silhouette rendue prend la taille de la photo, la place (x, y, z) ne bouge pas. Module pur.
import { silhouette } from './volume.mjs';

// v : volume (unités de la fit) ; e : élément { type, boite } ; f : focale en pixels ; metre : unité ; vue : viseur.
// Livre étroit et haut sur la photo : debout, vu par la tranche (largeur = tranche projetée, profondeur 15 cm, face à la caméra).
// Sinon : l, p, h mis à l'échelle de la silhouette rendue, pour que sa boîte égale celle de la photo.
export function mettreALaPhoto(v, e, { W, H, f, metre, vue }) {
  if (e.type !== 'livre' && e.type !== 'assiette') return v;
  const D = Math.hypot(v.x, v.z) || 1, wPx = (e.boite[2] - e.boite[0]) / 1000 * W, hPx = (e.boite[3] - e.boite[1]) / 1000 * H;
  if (e.type === 'livre' && hPx > 1.5 * wPx) return Object.assign(v, { l: wPx * D / f, h: hPx * D / f, p: .15 * metre, lacet: 0 });
  const g = silhouette(vue, v); if (!g) return v;
  const xs = g.map(p => p[0]), ys = g.map(p => p[1]), rw = Math.max(...xs) - Math.min(...xs), rh = Math.max(...ys) - Math.min(...ys);
  if (rw > 0 && rh > 0) { const kl = wPx / rw; Object.assign(v, { l: v.l * kl, p: v.p * kl, h: v.h * hPx / rh }); }
  return v;
}
