// Un garde-corps reconnu sur la photo y est visible : aucun mur ne doit passer devant lui.
// Le pan de mur qui le cache est coupé du côté où il dépasse, sans jamais entamer une fenêtre ou une porte. Module pur.
import { couper } from './contours.mjs';

const dansContour = (c, [x, y]) => { let s = 0; for (let i = 0; i < c.length; i++) { const [a, b] = [c[i], c[(i + 1) % c.length]], v = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); if (Math.abs(v) < 1e-9) continue; if (s && Math.sign(v) !== s) return false; s = Math.sign(v); } return true; };

// mur : { axe, valeur, contour } ; baies : intervalles [min, max] le long du mur ; ligne : { points, hauteur } ; œil en [0, 1, 0].
export function couperMur(mur, baies, ligne, { pas = 24, part = .25 } = {}) {
  const { axe, valeur, contour } = mur, k = axe === 0 ? 2 : 0, caches = []; let n = 0;
  for (let i = 0; i + 1 < ligne.points.length; i++) for (let j = 0; j <= pas; j++) {
    const p = ligne.points[i].map((v, d) => v + (ligne.points[i + 1][d] - v) * j / pas), y = p[1] + ligne.hauteur / 2, t = valeur / p[axe]; n++;
    if (t > 0 && t < .985 && dansContour(contour, [p[k] * t, 1 + (y - 1) * t])) caches.push(p[k] * t);
  }
  if (caches.length < n * part) return null;
  const u = contour.map(p => p[0]), bas = Math.min(...u), haut = Math.max(...u), a = Math.min(...caches), b = Math.max(...caches);
  // Deux coupes possibles, une par bout ; chacune s'arrête à la dernière baie de ce côté.
  const fin = Math.max(a - .02, ...baies.map(q => q[1] + .06)), debut = Math.min(b + .02, ...baies.map(q => q[0] - .06)), libres = (g, d) => caches.filter(c => c < g || c > d).length / caches.length;
  const choix = [{ g: bas, d: fin }, { g: debut, d: haut }].filter(c => c.d - c.g > .1 && libres(c.g, c.d) >= .5).sort((p, q) => (q.d - q.g) - (p.d - p.g))[0];
  if (!choix) return baies.length || libres(bas, a - .02) < 1 ? null : [];
  const r = couper(contour, 0, choix.g, choix.d); return r.length >= 3 ? r : null;
}

// Un objet vu dehors est devant la façade que son regard traverse : trop loin, il est ramené devant elle, à la même taille sur l'image.
// v : volume ; panneaux : [{ axe, valeur, contour: [[u, y], …] }]. Rend le facteur à appliquer (1 si rien ne le cache).
export function devantMurs(v, panneaux, marge = .05) {
  const y = v.y + v.h / 2; let k = 1;
  for (const { axe, valeur, contour } of panneaux) {
    const p = axe === 0 ? v.x : v.z, t = valeur / p; if (!(t > 0 && t < 1)) continue;
    const u = (axe === 0 ? v.z : v.x) * t, us = contour.map(q => q[0]), ys = contour.map(q => q[1]); if (u < Math.min(...us) || u > Math.max(...us) || 1 + (y - 1) * t < Math.min(...ys) || 1 + (y - 1) * t > Math.max(...ys)) continue;
    k = Math.min(k, t * (1 - (Math.min(v.l, v.p) / 2 * t + marge) / Math.hypot(v.x * t, v.z * t)));
  }
  return k;
}
