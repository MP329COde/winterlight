// Intérieur ouvert vu de dehors : la pièce n'est pas bâtie, mais sa charpente se voit. Chaque poutre est une barre
// d'un bout à l'autre de sa silhouette, à la profondeur que le relief lit à ce bout, jamais derrière le mur posé là.
import { axeDuMasque } from './chevrons.mjs';
import { barre } from './lineaires.mjs';
import { percerPlan } from './exterieur.mjs';
import { mediane } from './nuage.mjs';
import { rgb } from './interieur.mjs';

const unite = a => { const n = Math.hypot(...a) || 1; return a.map(v => v / n); };

// Distance (le long du regard r, depuis la caméra en (0, 1, 0)) au premier mur posé que ce regard traverse.
export function murDevant(r, vue, px, panneaux) {
  let d = Infinity;
  for (const { axe, valeur, contour } of panneaux) {
    const n = [axe === 0 ? 1 : 0, 0, axe === 2 ? 1 : 0], centre = [axe === 0 ? valeur : 0, 0, axe === 2 ? valeur : 0], q = percerPlan(vue, px, n, centre); if (!q) continue;
    const u = q[2 - axe], y = q[1]; let dedans = false;
    for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) { const [a, b] = contour[i], [c, e] = contour[j]; if ((b > y) !== (e > y) && u < a + (y - b) / (e - b) * (c - a)) dedans = !dedans; }
    if (dedans) d = Math.min(d, Math.hypot(q[0], q[1] - 1, q[2]));
  }
  return d;
}

export function charpenteOuverte({ inventaire, nuage, panneaux = [], metre }) {
  const { vue } = nuage, objets = [];
  for (const e of inventaire.elements.filter(e => e.type === 'poutre' && !e.vu_par_vitre)) {
    const masque = inventaire.masques[e.id], axe = masque && axeDuMasque(masque, 2), P = nuage.points(e.id); if (!axe || P.length < 4) continue;
    const u = unite(vue.rayon(masque.w / 2, masque.h / 2)), v = unite(vue.rayon(masque.w / 2 + 1, masque.h / 2)), pixel = Math.hypot(...u.map((k, i) => k - v[i])); // angle d'un pixel du masque
    // Les points de la poutre, rangés le long de son regard de a vers b : chaque bout prend la distance de son tiers.
    const ra = unite(vue.rayon(...axe.a)), rb = unite(vue.rayon(...axe.b)), sens = rb.map((k, i) => k - ra[i]);
    const tris = P.map(p => { const q = [p[0], p[1] - 1, p[2]], d = Math.hypot(...q); return { d, s: unite(q).reduce((t, k, i) => t + (k - ra[i]) * sens[i], 0) }; }).sort((a, b) => a.s - b.s), tiers = Math.max(2, Math.ceil(tris.length / 3));
    const bout = (px, r, l) => {
      const d = Math.min(mediane(l.map(q => q.d)), murDevant(r, vue, px, panneaux)), large = Math.max(.08 * metre, Math.min(.3 * metre, axe.large * pixel * d));
      return { p: r.map((k, i) => (i === 1 ? 1 : 0) + k * (d - large)), large };
    };
    const A = bout(axe.a, ra, tris.slice(0, tiers)), B = bout(axe.b, rb, tris.slice(-tiers)), large = (A.large + B.large) / 2;
    objets.push({ id: e.id, type: e.type, bouts: [A.p, B.p], pieces: [{ couleur: rgb(e.couleur), rugosite: .6, triangles: barre(A.p, B.p, large / 2, 4) }] });
  }
  return objets;
}
