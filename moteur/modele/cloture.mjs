// Clôture de champ en biais : aucun plan des murs ne la porte, son pied se lit alors sur ses poteaux, percés jusqu'au sol.
import { percer } from './piece.mjs';
import { centile, mediane } from './nuage.mjs';

const dans = ([a, b, c, d], [x0, y0, x1, y1], m = 14) => a > x0 - m && c < x1 + m && b > y0 - m && d < y1 + m;

// e : garde-corps ou clôture sans plan. Rend { points (au sol, du plus proche du bord gauche au plus à droite), hauteur, champ, tige, pieces } ou null.
export function clotureSurPoteaux(e, { inventaire, nuage, W, H, metre }) {
  if (['terrasse', 'porche', 'balcon', 'ponton'].includes(inventaire.elements.find(o => o.id === e.pose_sur)?.type)) return null;
  const vue = nuage.vue, pieds = [];
  for (const p of inventaire.elements) {
    if (p.type !== 'poteau' || p.vu_par_vitre || !dans(p.boite, e.boite)) continue;
    const [x0, y0, x1, y1] = p.boite; if (y1 > 996) continue; // pied coupé par le bas de l'image
    const u = (x0 + x1) / 2000 * W, q = percer(vue, [u, y1 / 1000 * H], 1, 0); if (!q) continue;
    const D = Math.hypot(q[0], q[2]), r = vue.rayon(u, y0 / 1000 * H), h = 1 + r[1] / Math.hypot(r[0], r[2]) * D; if (h < .35 * metre || h > 2 * metre) continue;
    const c = vue.rayon(x0 / 1000 * W, y1 / 1000 * H), d = vue.rayon(x1 / 1000 * W, y1 / 1000 * H), large = Math.abs(Math.atan2(d[0], -d[2]) - Math.atan2(c[0], -c[2])) * D;
    pieds.push({ id: p.id, p: [q[0], 0, q[2]], h, large, u });
  }
  if (pieds.length < 2) return null;
  pieds.sort((a, b) => a.u - b.u);
  const points = []; for (const { p } of pieds) if (!points.length || Math.hypot(p[0] - points.at(-1)[0], p[2] - points.at(-1)[2]) > .25 * metre) points.push(p);
  if (points.length < 2 || Math.hypot(points.at(-1)[0] - points[0][0], points.at(-1)[2] - points[0][2]) < .8 * metre) return null;
  const hauteur = mediane(pieds.map(q => q.h));
  // La photo coupe la clôture : elle continue dans la direction de sa dernière travée jusqu'au bord de l'image, de trois mètres au plus.
  for (const [cote, bout, avant, sorti] of [['gauche', 0, 1, u => u <= 0], ['droite', points.length - 1, points.length - 2, u => u >= W]]) {
    if (!e.hors_champ?.includes(cote)) continue; const a = points[bout], b = points[avant], L = Math.hypot(a[0] - b[0], a[2] - b[2]), d = [(a[0] - b[0]) / L, 0, (a[2] - b[2]) / L]; let fin = null;
    for (let t = .25; t <= 3; t += .25) { const q = [a[0] + d[0] * t * metre, 0, a[2] + d[2] * t * metre], v = vue.pixel([q[0], hauteur / 2 - 1, q[2]]); if (!v) break; fin = q; if (sorti(v[0])) break; }
    if (fin) { if (bout) points.push(fin); else points.unshift(fin); }
  }
  const tige = Math.max(.06 * metre, Math.min(.18 * metre, centile(pieds.map(q => q.large), .5)));
  // Son bois est celui de ses poteaux : la teinte de toute la clôture est pâlie par la neige des lisses et le fond vu entre elles.
  return { points, hauteur, champ: true, tige, montants: pieds.map(q => q.id), pieces: [] };
}
