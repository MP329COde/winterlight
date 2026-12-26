// Ponton en bois : des planches sur des longerons, des pieux qui descendent dans l'eau, une mince couche de neige dessus.
// Le contour est celui de la dalle (convexe, coordonnées de contour : z négatif = monde). Module pur.
import { prisme } from '../contours.mjs';
import { cylindre, pave, poser } from '../formes.mjs';

const BOIS = [112, 96, 80], POUTRE = [88, 76, 66], NEIGE = [232, 238, 246];

// Un contour en coordonnées du monde : [x, y, z] vers le haut, z = -contour[1].
const monde = contour => contour.map(([x, z]) => [x, -z]);
const centre = P => [P.reduce((s, p) => s + p[0], 0) / P.length, P.reduce((s, p) => s + p[1], 0) / P.length];
// Angle, dans le plan x-z, d'un vecteur : le lacet qui pose l'axe x de la pièce sur lui.
const lacet = ([x, z]) => -Math.atan2(z, x) * 180 / Math.PI;

// Le segment de droite v = c, à l'intérieur d'un polygone convexe, dans les coordonnées (u, v).
function coupe(P, c) {
  const us = []; for (let i = 0; i < P.length; i++) { const [u0, v0] = P[i], [u1, v1] = P[(i + 1) % P.length]; if ((v0 - c) * (v1 - c) <= 0 && v0 !== v1) us.push(u0 + (u1 - u0) * (c - v0) / (v1 - v0)); }
  return us.length >= 2 ? [Math.min(...us), Math.max(...us)] : null;
}

// Les pièces du ponton, en mètres du monde. y : niveau du dessus des planches ; eau : niveau de l'eau.
export function ponton({ contour, y, eau, metre }) {
  const P = monde(contour), c = centre(P);
  // Le long axe : la plus longue arête du contour.
  let a = P[0], b = P[1], best = -1; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const d = Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]); if (d > best) { best = d; a = P[i]; b = P[j]; } }
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, U = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], V = [-U[1], U[0]];
  const en = p => [(p[0] - c[0]) * U[0] + (p[1] - c[1]) * U[1], (p[0] - c[0]) * V[0] + (p[1] - c[1]) * V[1]];
  const Q = P.map(en), monte = (u, v) => [c[0] + u * U[0] + v * V[0], c[1] + u * U[1] + v * V[1]];
  const vs = Q.map(q => q[1]), v0 = Math.min(...vs), v1 = Math.max(...vs), us = Q.map(q => q[0]), u0 = Math.min(...us), u1 = Math.max(...us);
  const ep = .045 * metre, larg = .14 * metre, joint = .014 * metre, poutre = .1 * metre, hPoutre = .12 * metre;
  const planches = [], poutres = [], pieux = [], neige = [];
  // Planches : des lames parallèles à U, coupées par le contour.
  for (let v = v0 + larg / 2; v < v1 - larg / 4; v += larg + joint) {
    const s = coupe(Q, Math.min(v1 - 1e-6, Math.max(v0 + 1e-6, v))); if (!s || s[1] - s[0] < .15 * metre) continue;
    const m = monte((s[0] + s[1]) / 2, v), ang = Math.atan2(U[1], U[0]);
    planches.push(...poser(pave(s[1] - s[0], ep, larg * .92), { position: [m[0], y - ep, m[1]], lacet: -ang * 180 / Math.PI }));
  }
  // Longerons : sous les planches, perpendiculaires, à trois places le long du ponton.
  for (const f of [.15, .5, .85]) { const m = monte(u0 + (u1 - u0) * f, (v0 + v1) / 2);
    poutres.push(...poser(pave(v1 - v0, hPoutre, poutre), { position: [m[0], y - ep - hPoutre, m[1]], lacet: lacet(V) })); }
  // Pieux : aux sommets du contour, un peu rentrés ; ils descendent sous l'eau et dépassent du plancher.
  const pts = P.map(p => [c[0] + (p[0] - c[0]) * .96, c[1] + (p[1] - c[1]) * .96]).slice(0, 8);
  for (const p of pts) pieux.push(...poser(cylindre(.06 * metre, y + .45 * metre - (eau - .5 * metre), 8), { position: [p[0], eau - .5 * metre, p[1]] }));
  // Neige : une mince couche sur les planches, qui laisse voir le bord du bois.
  const cc = P.map(p => [c[0] + (p[0] - c[0]) * .93, -(c[1] + (p[1] - c[1]) * .93)]), ep2 = .025 * metre, tr = prisme(cc, ep2).map(t => t.map(([a, b, k]) => [a, y + k + ep2 / 2, -b]));
  neige.push(...tr);
  return [{ triangles: planches, couleur: BOIS, rugosite: .85 }, { triangles: [...poutres, ...pieux], couleur: POUTRE, rugosite: .9 }, { triangles: neige, couleur: NEIGE, rugosite: .95 }];
}
