// Vraies montagnes : chaque relief reconnu devient un versant en volume, sa crête lue sur la photo, ses neiges et ses rochers rangés en quelques teintes mesurées.
// Rien n'est projeté : la photo ne donne que la ligne de crête, et dit pour chaque pan de terrain s'il est clair ou sombre. Module pur ; unité : hauteur de caméra.
import { cadre, decompresser } from '../inventaire/masques.mjs';

const lisse = t => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); }, alea = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
export const RELIEFS = new Set(['relief', 'montagne', 'colline']);

// Teintes d'un versant : ses cases, de la plus sombre à la plus claire, en « n » groupes ; chacune prend la moyenne de son groupe.
export function grouper(couleurs, n = 4) {
  const l = couleurs.map((c, i) => ({ i, v: .3 * c[0] + .59 * c[1] + .11 * c[2] })).sort((a, b) => a.v - b.v), r = new Array(couleurs.length), min = l[0].v, max = l.at(-1).v, g = l.map(x => Math.min(n - 1, Math.floor((x.v - min) / Math.max(1e-6, max - min) * n)));
  const teintes = []; for (let k = 0; k < n; k++) { const m = l.filter((_, j) => g[j] === k); if (!m.length) { teintes.push(null); continue; } teintes.push([0, 1, 2].map(j => m.reduce((s, x) => s + couleurs[x.i][j], 0) / m.length)); for (const x of m) r[x.i] = k; }
  return { groupe: r, teintes };
}
// elements : reliefs avec leur masque ; distance : celle du plus proche. Les versants que la photo montre devant les autres sont plus près. Rend [{ id, pieces }].
export function montagnes({ elements, masques, vue, photo, W, H, distance, colonnes = 200, rangs = 40 }) {
  const l = elements.filter(e => RELIEFS.has(e.type) && !e.vu_par_vitre && e.aire > .4 && masques[e.id]).map(e => ({ e, m: masques[e.id], c: cadre(masques[e.id]) })).filter(({ c }) => { const r = vue.rayon((c[0] + c[2]) / 2, c[1]); return r[1] / Math.hypot(r[0], r[2]) > .03; });
  // Le pied le plus bas sur la photo est le plus proche ; chacun a sa profondeur, pour qu'aucun n'en traverse un autre.
  l.sort((a, b) => b.c[3] - a.c[3]); return l.map(({ e, m, c: [x0, y0, x1, y1] }, k) => {
    const bits = decompresser(m), n = Math.max(6, Math.min(colonnes, Math.round((x1 - x0) / W * colonnes))), haut = [], bas = [];
    for (let i = 0; i <= n; i++) { const u = Math.min(x1 - 1, Math.round(x0 + (x1 - 1 - x0) * i / n)); let a = y0; while (a < y1 && !bits[a * W + u]) a++; let b = y1 - 1; while (b > a && !bits[b * W + u]) b--; haut.push(a < y1 ? a : null); bas.push(a < y1 ? b : null); }
    for (const t of [haut, bas]) for (let i = 0; i <= n; i++) if (t[i] === null) { let g = i, d = i; while (g >= 0 && t[g] === null) g--; while (d <= n && t[d] === null) d++; t[i] = g < 0 ? t[d] : d > n ? t[g] : t[g] + (t[d] - t[g]) * (i - g) / (d - g); }
    const D = distance * (1 + .07 * k), y = (i, j) => haut[i] + (Math.max(bas[i], haut[i] + 4) - haut[i]) * j / rangs, P = [];
    for (let j = 0; j <= rangs; j++) for (let i = 0; i <= n; i++) { const r = vue.rayon(x0 + (x1 - x0) * i / n, y(i, j)), h = Math.hypot(r[0], r[2]), f = j / rangs, d = D * (1.05 - .05 * lisse(f)) * (1 + (j && j < rangs ? .012 * (alea(i, j) - .5) : 0)); P.push([r[0] / h * d, 1 + r[1] / h * d, r[2] / h * d]); }
    // Sous la partie visible, le versant descend jusqu'au sol : les arbres de devant en cachent le pied.
    for (let i = 0; i <= n; i++) { const p = P[rangs * (n + 1) + i]; P.push([p[0], Math.min(p[1], -.5), p[2]]); }
    const cases = []; for (let j = 0; j < rangs; j++) for (let i = 0; i < n; i++) { const a = Math.floor(x0 + (x1 - x0) * i / n), b = Math.max(a + 1, Math.floor(x0 + (x1 - x0) * (i + 1) / n)), g = Math.floor(y(i, j)), d = Math.max(g + 1, Math.floor(y(i, j + 1))), s = [0, 0, 0]; let t = 0;
      for (let v = g; v < Math.min(H, d); v += 2) for (let u = a; u < Math.min(W, b); u += 2) if (bits[v * W + u]) { const q = 3 * (v * W + u); for (let z = 0; z < 3; z++) s[z] += photo.data[q + z]; t++; } cases.push(t ? s.map(v => v / t) : j ? cases[(j - 1) * n + i] : null); }
    const plein = cases.find(Boolean) ?? [96, 112, 136], { groupe, teintes } = grouper(cases.map(c => c ?? plein)), lots = teintes.map(() => []);
    for (let j = 0; j <= rangs; j++) for (let i = 0; i < n; i++) { const o = j * (n + 1) + i, g = groupe[Math.min(j, rangs - 1) * n + i], [a, b, c, d] = [P[o], P[o + 1], P[o + n + 1], P[o + n + 2]], r = Math.min(j, rangs - 1), au = (x, y) => groupe[Math.max(0, Math.min(rangs - 1, y)) * n + Math.max(0, Math.min(n - 1, x))];
      // Un coin de case dont les deux voisins sont d'une même autre teinte la prend : les limites de neige vont en biais, pas en escalier.
      const coin = (x, y) => { const p = au(i + x, r), q = au(i, r + y); return p === q ? p : g; };
      if ((i + j) % 2) lots[coin(-1, -1)].push([a, c, b]), lots[coin(1, 1)].push([b, c, d]); else lots[coin(-1, 1)].push([a, c, d]), lots[coin(1, -1)].push([a, d, b]); }
    return { id: e.id, type: e.type, pieces: teintes.flatMap((c, g) => c && lots[g].length ? [{ couleur: c.map(Math.round), rugosite: 1, emission: .8, triangles: lots[g] }] : []) };
  });
}
