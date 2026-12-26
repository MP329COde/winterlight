// Sol lisse (béton ciré, carrelage, résine) : une seule couleur ne suffit pas, il renvoie le jour d'un côté et les lampes de l'autre.
// Un simple dégradé d'un bout à l'autre de la pièce est ajusté sur la photo ; aucun détail de l'image n'est repris. Module pur.
import { decompresser } from '../inventaire/masques.mjs';

const lineaire = v => { const x = v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; };

// Moindres carrés : valeur = Σ c·base(x, z). points : [[x, z, valeur]]. Rend les coefficients, ou null si le système est dégénéré.
const PLAN = (x, z) => [1, x, z], COURBE = (x, z) => [1, x, z, x * x, x * z, z * z];
export function ajuster(points, base = PLAN) {
  const n = base(0, 0).length, M = Array.from({ length: n }, () => new Array(n + 1).fill(0)); for (const [x, z, v] of points) { const u = base(x, z); for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] += u[i] * u[j]; M[i][n] += u[i] * v; } }
  for (let i = 0; i < n; i++) { let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k; if (Math.abs(M[p][i]) < 1e-9) return null; [M[i], M[p]] = [M[p], M[i]]; for (let k = 0; k < n; k++) if (k !== i) { const f = M[k][i] / M[i][i]; for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j]; } }
  return M.map((l, i) => l[n] / l[i]);
}
export const plan = points => ajuster(points);

// Teinte du sol en tout point (x, z) du monde, bornée à ce que la photo montre. y : hauteur du sol, caméra à la hauteur 1.
export function degrade(photo, masque, vue, y) {
  const bits = decompresser(masque), { width: w, height: h, data } = photo, l = [], pas = Math.max(1, Math.floor(Math.sqrt(w * h / 60000)));
  for (let j = 0; j < h; j += pas) for (let i = 0; i < w; i += pas) { if (!bits[j * w + i]) continue; const r = vue.rayon(i + .5, j + .5); if (r[1] > -.02) continue; const t = (y - 1) / r[1]; if (t > 0) l.push([r[0] * t, r[2] * t, 3 * (j * w + i)]); }
  if (l.length < 60) return null;
  // Le jour d'une baie, une zone d'ombre puis une lampe : un plan ne suit pas ces trois tons, une surface courbe si. Repère centré et réduit, pour la stabilité.
  const milieu = k => { const v = l.map(p => p[k]).sort((a, b) => a - b), q = t => v[Math.floor(v.length * t)]; return [q(.5), Math.max(1e-3, q(.95) - q(.05))]; }, [x0, ex] = milieu(0), [z0, ez] = milieu(1), N = (x, z) => [Math.max(-1, Math.min(1, (x - x0) / ex)), Math.max(-1, Math.min(1, (z - z0) / ez))];
  const f = [0, 1, 2].map(k => { const p = l.map(([x, z, j]) => [...N(x, z), data[j + k]]), v = p.map(q => q[2]).sort((a, b) => a - b), courbe = ajuster(p, COURBE), c = courbe ?? ajuster(p); return c && { c, base: courbe ? COURBE : PLAN, bas: v[Math.floor(v.length * .1)], haut: v[Math.floor(v.length * .9)] }; });
  return f.some(q => !q) ? null : (x, z) => { const n = N(x, z); return f.map(({ c, base, bas, haut }) => Math.max(bas, Math.min(haut, base(...n).reduce((s, b, i) => s + b * c[i], 0)))); };
}

// triangles vus de dessus → mailles régulières, sans fente : chaque triangle est coupé en quatre jusqu'à la taille voulue.
export function mailler(triangles, taille) {
  let t = triangles; const long = l => Math.max(...l.flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(...p.map((v, k) => v - q[k])))));
  for (let n = 0; n < 6 && long(t) > taille; n++) t = t.flatMap(([a, b, c]) => { const m = (p, q) => p.map((v, k) => (v + q[k]) / 2), d = m(a, b), e = m(b, c), f = m(c, a); return [[a, d, f], [d, b, e], [f, e, c], [d, e, f]]; });
  return t;
}
// mat : part de la teinte vue qui vient de la matière ; le reste est du reflet, que le rendu ajoute lui-même. vif : ce reflet vient du ciel et délave la teinte, renforcée d'autant.
// Pièce prête pour le fichier 3D : teinte(p) rend la couleur (0 à 255) en un point de la surface.
export function polir(triangles, teinte, { taille = .8, rugosite = .55, mat = .7, vif = 1.5 } = {}) {
  const t = mailler(triangles, taille), c = t.map(l => l.map(p => { const q = teinte(p), g = .3 * q[0] + .59 * q[1] + .11 * q[2]; return q.map(v => Math.max(0, Math.min(255, (g + (v - g) * vif) * mat))); })), M = [0, 1, 2].map(k => Math.max(1, ...c.flat().map(v => v[k])));
  return { triangles: t, normales: t.map(l => l.map(() => [0, 1, 0])), couleur: M, rugosite, ombres: c.map(l => l.map(v => v.map((x, k) => lineaire(x) / lineaire(M[k])))) };
}
