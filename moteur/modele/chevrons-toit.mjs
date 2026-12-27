// Le dessous d'un porche vu d'en bas n'est pas une plaque : des chevrons le traversent et une sablière relie les têtes de poteaux.
// Module pur ; unité : mètres. points : contour du pan (sa face basse) ; poteaux : [{ x, z, haut }].
import { repere } from './poteaux.mjs';
import { barre } from './lineaires.mjs';

const dot = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0), moins = (a, b) => a.map((v, k) => v - b[k]), plus = (a, b, t) => a.map((v, k) => v + b[k] * t);
const unite = a => { const n = Math.hypot(...a) || 1; return a.map(v => v / n); };
export const PAS = .6, DEMI = .07;

export function charpenteDeToit(points, poteaux) {
  const { n: nn, centre } = repere(points), n = nn[1] > 0 ? nn : nn.map(v => -v); if (n[1] < .5) return null;
  // Les chevrons vont dans le sens le plus court du pan : du mur vers l'égout.
  const surPlan = axe => unite(plus(axe, n, -dot(axe, n))), axes = [surPlan([1, 0, 0]), surPlan([0, 0, 1])], large = a => { const l = points.map(p => dot(moins(p, centre), a)); return Math.max(...l) - Math.min(...l); };
  const [d, t] = large(axes[0]) <= large(axes[1]) ? axes : [axes[1], axes[0]];
  const P = points.map(p => [dot(moins(p, centre), t), dot(moins(p, centre), d)]), s0 = Math.min(...P.map(p => p[0])), s1 = Math.max(...P.map(p => p[0]));
  const sur = (s, q) => plus(plus(plus(centre, t, s), d, q), n, -DEMI), chevrons = [];
  const nombre = Math.floor((s1 - s0 - 2 * DEMI) / PAS);
  for (let i = 0; i <= nombre; i++) {
    const s = s0 + DEMI + (nombre ? i * (s1 - s0 - 2 * DEMI) / nombre : 0) * 1, x = Math.min(s1 - 1e-4, Math.max(s0 + 1e-4, s));
    const q = P.flatMap((a, j) => { const b = P[(j + 1) % P.length]; return (a[0] - x) * (b[0] - x) <= 0 && Math.abs(b[0] - a[0]) > 1e-9 ? [a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])] : []; });
    if (q.length > 1 && Math.max(...q) - Math.min(...q) > .4) chevrons.push(...barre(sur(s, Math.min(...q)), sur(s, Math.max(...q)), DEMI, 4));
  }
  // La sablière : entre deux poteaux qui montent jusqu'au toit, à peu près à la même distance ; elle passe sous les chevrons.
  const niveau = (x, z) => centre[1] - (n[0] * (x - centre[0]) + n[2] * (z - centre[2])) / n[1];
  const tetes = poteaux.filter(p => p.haut > niveau(p.x, p.z) - .5).sort((a, b) => a.x - b.x), sabliere = [];
  for (let i = 0; i + 1 < tetes.length; i++) {
    const a = tetes[i], b = tetes[i + 1]; if (b.x - a.x < .8 || b.x - a.x > 4.5 || Math.abs(a.z - b.z) > 1.3) continue;
    const y = p => Math.min(p.haut, niveau(p.x, p.z) - 2 * DEMI - .06);
    sabliere.push(...barre([a.x, y(a), a.z], [b.x, y(b), b.z], DEMI * 1.3, 4));
  }
  return chevrons.length ? { chevrons, sabliere } : null;
}
