// Maison vue de biais : la neige du toit est lue comme un seul long versant, et la façade au bout de ce toit, qui en est le pignon,
// monte en rectangle. Quand la pointe du toit vue sur la photo tombe dans cette façade, le faîte passe par elle, le toit
// avance jusqu'à la façade et celle-ci s'arrête sous ses deux pentes.
import { prisme } from './contours.mjs';
import { surMur } from './interieur.mjs';
import { percer } from './piece.mjs';
import { pan } from './exterieur.mjs';

// Partie d'un contour [u, y] sous la droite y = haut + pente * (u - u0).
export function sousDroite(contour, haut, pente, u0) {
  const f = ([u, y]) => y - haut - pente * (u - u0), r = [];
  contour.forEach((p, i) => { const q = contour[(i + 1) % contour.length], a = f(p), b = f(q); if (a <= 0) r.push(p); if (a * b < 0) r.push(p.map((v, k) => v + (q[k] - v) * a / (a - b))); });
  return r;
}

export function facadesEnPignon(objets, { inventaire, vue, W, H, metre }) {
  for (const t of objets.filter(o => o.type === 'toit' && o.pan?.points.length === 4)) {
    const r = objets.find(o => o.id === `revers-${t.id}` && o.pan?.points.length === 4), e = inventaire.elements.find(e => e.id === t.id); if (!r || !e?.contour) continue;
    const P = [t.pan.points, r.pan.points], haut = Math.max(...P[0].map(p => p[1])), faite = P[0].filter(p => haut - p[1] < 1e-6); if (faite.length !== 2) continue;
    const l = Math.abs(faite[0][0] - faite[1][0]) > Math.abs(faite[0][2] - faite[1][2]) ? 0 : 2, k = 2 - l;
    const pans = P.map(pts => { const bas = pts.reduce((a, p) => p[1] < a[1] ? p : a), d = bas[k] - faite[0][k]; return { bas: bas[1], s: Math.sign(d), pente: (haut - bas[1]) / Math.abs(d) }; });
    if (pans[0].s * pans[1].s !== -1 || !pans.every(p => p.pente > .1 && p.pente < 3)) continue;
    const L = P.flat().map(p => p[l]), [z0, z1] = [Math.min(...L), Math.max(...L)], bout = Math.abs(z0) < Math.abs(z1) ? z0 : z1;
    const pointe = e.contour.reduce((a, b) => b[1] < a[1] ? b : a);
    const murs = objets.filter(o => o.type === 'mur' && o.panneau?.axe === l && !o.pignon && o.panneau.valeur * bout > 0 && Math.abs(o.panneau.valeur - bout) < 1.5 * metre);
    for (const mur of murs) {
      const { valeur, epaisseur, contour } = mur.panneau, q = percer(vue, [pointe[0] / 1000 * W, pointe[1] / 1000 * H], l, valeur); if (!q) continue;
      const F = q[k], T = q[1], u = contour.map(p => p[0]);
      if (Math.abs(F - faite[0][k]) > 1.2 * metre || Math.abs(T - haut) > 1.2 * metre || F < Math.min(...u) - .5 * metre || F > Math.max(...u) + .5 * metre || !pans.every(p => T > p.bas + .5 * metre)) continue;
      // Une façade qui ne dépasse pas sous les pentes n'est pas le pignon de ce toit.
      let c = contour; for (const p of pans) c = sousDroite(c, T - .1 * metre, -p.s * p.pente, F);
      if (c.length < 3 || Math.max(...c.map(p => p[1])) < Math.max(...pans.map(p => p.bas))) continue;
      const avant = valeur - Math.sign(valeur) * .3 * metre;
      for (const [i, o] of [t, r].entries()) {
        const p = pans[i], demi = (T - p.bas) / p.pente;
        o.pan.points = P[i].map(v => { const n = [0, 0, 0], enHaut = haut - v[1] < 1e-6; n[k] = enHaut ? F : F + p.s * demi; n[1] = enHaut ? T : p.bas; n[l] = Math.abs(v[l] - bout) < 1e-6 ? avant : v[l]; return n; });
        o.pieces[0].triangles = pan(o.pan.points, o.pan.epaisseur);
      }
      mur.pignon = true; mur.panneau.contour = c; mur.pieces[0].triangles = surMur(prisme(c, epaisseur), l, valeur + (l === 2 ? -1 : Math.sign(valeur)) * epaisseur / 2);
      break;
    }
  }
}
