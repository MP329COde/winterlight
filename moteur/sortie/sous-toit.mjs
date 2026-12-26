// Le dessous d'un toit vu d'en bas. Winterlight donne une seule couleur aux deux faces d'un pan ; quand la photo montre un
// lambris sous un toit de tôle, il devient une mince sous-face, séparée et modifiable. Module pur.
import { decompresser } from '../inventaire/masques.mjs';
import { mediane } from '../modele/nuage.mjs';
import { repere } from '../modele/poteaux.mjs';

const interieur = (c, x, y) => { let d = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) if (c[i][1] > y !== c[j][1] > y && x < (c[j][0] - c[i][0]) * (y - c[i][1]) / (c[j][1] - c[i][1]) + c[i][0]) d = !d; return d; };

// Vrai si l'œil (à hauteur 1) voit la face basse du pan.
export function vuDessous(points) { const q = repere(points); return q.n[0] * -q.centre[0] + q.n[1] * (1 - q.centre[1]) + q.n[2] * -q.centre[2] < 0 === q.n[1] > 0; }

// pan : { points, epaisseur } ; rend { points, couleur } de la sous-face, ou null si la photo ne montre pas un autre matériau.
export function sousFace(pan, toit, { vue, photo, inventaire }) {
  if (!vuDessous(pan.points)) return null; const W = photo.width, H = photo.height, c = pan.points.map(([x, y, z]) => vue.pixel([x, y - 1, z])); if (c.some(p => !p)) return null;
  // Ne comptent que les points de la maison elle-même : ni ciel, ni fenêtre, ni objet accroché devant.
  const couvre = inventaire.elements.filter(e => inventaire.masques[e.id]).map(e => ({ fond: e.type === 'maison', decor: ['forêt', 'terrain'].includes(e.type), m: inventaire.masques[e.id] })).map(e => ({ ...e, bits: decompresser(e.m) }));
  const x = c.map(p => p[0]), y = c.map(p => p[1]), a = Math.max(0, Math.min(...x)), b = Math.min(W, Math.max(...x)), h = Math.max(0, Math.min(...y)), d = Math.min(H, Math.max(...y)), pas = Math.max(1, Math.sqrt(Math.max(1, (b - a) * (d - h)) / 3000)), vus = []; let n = 0;
  for (let v = h; v < d; v += pas) for (let u = a; u < b; u += pas) {
    if (!interieur(c, u, v)) continue; n++; const dans = e => e.bits[Math.min(e.m.h - 1, Math.floor(v / H * e.m.h)) * e.m.w + Math.min(e.m.w - 1, Math.floor(u / W * e.m.w))];
    if (!couvre.some(e => e.fond && dans(e)) || couvre.some(e => !e.fond && !e.decor && dans(e))) continue; const i = 3 * (Math.floor(v) * W + Math.floor(u)); vus.push([photo.data[i], photo.data[i + 1], photo.data[i + 2]]);
  }
  if (vus.length < 60 || vus.length < n * .08) return null; // Un autre matériau : plus chaud que le toit, sur une bonne part de ce qu'on en voit (le reste est l'ombre et les rives).
  const chaleur = c => c[0] / Math.max(1, c[2]), chauds = vus.filter(c => chaleur(c) > Math.max(1.3, 1.35 * chaleur(toit))); if (chauds.length < Math.max(40, vus.length * .25)) return null;
  const couleur = [0, 1, 2].map(k => mediane(chauds.map(p => p[k])));
  const q = repere(pan.points), s = q.n[1] > 0 ? -1 : 1, e = pan.epaisseur + .012; return { couleur, points: pan.points.map(p => p.map((v, k) => q.centre[k] + (v - q.centre[k]) * .985 + s * q.n[k] * e)) };
}
