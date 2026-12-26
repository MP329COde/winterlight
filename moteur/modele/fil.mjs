// Fil d'une guirlande : le plus long chemin à l'intérieur de son masque. Une arche garde ses deux branches et une
// guirlande coupée par un poteau donne plusieurs fils, là où une moyenne par colonne les confondrait. Module pur.
import { aire, decompresser, morceaux } from '../inventaire/masques.mjs';

// Distance de proche en proche depuis un pixel ; rend le dernier atteint et le pixel précédent de chacun.
function propager(bits, w, h, depart) {
  const avant = new Int32Array(w * h).fill(-1), dist = new Int32Array(w * h).fill(-1), file = [depart]; dist[depart] = 0; let dernier = depart;
  for (let i = 0; i < file.length; i++) { const c = dernier = file[i], x = c % w; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const X = x + dx, n = c + dx + dy * w; if (X < 0 || X >= w || n < 0 || n >= w * h || !bits[n] || dist[n] >= 0) continue; dist[n] = dist[c] + 1; avant[n] = c; file.push(n); } }
  return { dernier, avant, dist };
}

const milieu = m => { let su = 0, sv = 0, n = 0; for (let k = 0; k < m.plages.length; k += 2) for (let i = m.plages[k]; i < m.plages[k] + m.plages[k + 1]; i++) { su += i % m.w; sv += Math.floor(i / m.w); n++; } return [su / n, sv / n]; };
// Au bout d'un fil lumineux, la photo ne garde parfois que des ampoules isolées : celles qui sont dans son alignement, de proche en proche, le prolongent.
export function prolonger(fil, ampoules, epaisseur) {
  let l = fil; const reste = ampoules.slice();
  for (let cote = 0; cote < 2; cote++) { l = l.slice().reverse();
    for (;;) { const b = l.at(-1), a = l[Math.max(0, l.length - 5)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], c = reste.map((p, i) => { const x = p[0] - b[0], y = p[1] - b[1], s = x * d[0] + y * d[1]; return { p, i, s, e: Math.abs(x * d[1] - y * d[0]) }; }).filter(q => q.s > 0 && q.s < 5 * epaisseur && q.e < Math.max(3, .3 * q.s, .6 * epaisseur)).sort((p, q) => p.s - q.s)[0]; if (!c) break; l.push(c.p); reste.splice(c.i, 1); } }
  return l;
}
// Fils d'un masque, du plus grand au plus petit : [{ points: [[u, v], …], epaisseur }] en pixels.
export function fils(masque, { part = .05, max = 5, pas = 14, autres = [], ampoules = false } = {}) {
  const total = aire(masque), { w, h } = masque;
  // Un morceau déjà reconnu à part, dans une guirlande plus petite, n'est pas construit deux fois.
  const deja = autres.filter(m => m && m.w === w && m.h === h && aire(m) < total).map(m => decompresser(m)), double = m => deja.some(d => { let n = 0; for (let k = 0; k < m.plages.length; k += 2) for (let i = m.plages[k]; i < m.plages[k] + m.plages[k + 1]; i++) n += d[i]; return n > aire(m) * .5; });
  const seuil = Math.max(12, total * part), isolees = ampoules ? morceaux(masque, 5).filter(m => aire(m) < seuil).map(milieu) : [];
  return morceaux(masque, seuil).filter(m => !double(m)).sort((a, b) => aire(b) - aire(a)).slice(0, max).map(m => {
    const bits = decompresser(m), A = propager(bits, w, h, bits.indexOf(1)).dernier, { dernier: B, avant, dist } = propager(bits, w, h, A), L = dist[B]; if (L < 6) return null;
    const chemin = []; for (let c = B; c >= 0; c = avant[c]) chemin.push(c); const epaisseur = aire(m) / L, r = Math.max(2, Math.ceil(epaisseur * .8)), n = Math.max(3, Math.min(28, Math.round(L / pas)));
    // Chaque point est ramené au milieu de l'épaisseur, parmi les pixels à la même distance le long du fil.
    const points = Array.from({ length: n + 1 }, (_, i) => { const c = chemin[Math.round(i / n * (chemin.length - 1))], x = c % w, y = (c - x) / w; let su = 0, sv = 0, k = 0; for (let v = Math.max(0, y - r); v <= Math.min(h - 1, y + r); v++) for (let u = Math.max(0, x - r); u <= Math.min(w - 1, x + r); u++) { const q = v * w + u; if (bits[q] && Math.abs(dist[q] - dist[c]) <= r) { su += u; sv += v; k++; } } return [su / k, sv / k]; });
    return { points: prolonger(points, isolees, epaisseur), epaisseur };
  }).filter(Boolean);
}

// Support de chaque point d'un fil. Un seul objet s'il en porte presque tous les points, sinon le plus proche de chacun.
// supports : [{ boite en pixels, rang }], du rang préféré (0) au dernier.
export function supporter(points, supports, marge) {
  const ecart = ([u, v], b) => Math.hypot(Math.max(0, b[0] - u, u - b[2]), Math.max(0, b[1] - v, v - b[3])), aireDe = b => (b[2] - b[0]) * (b[3] - b[1]);
  const seul = l => l.filter(s => points.filter(p => ecart(p, s.boite) <= marge).length >= points.length * .8).sort((a, b) => a.rang - b.rang || aireDe(a.boite) - aireDe(b.boite))[0], un = seul(supports); if (un) return points.map(() => un);
  // Un fil tenu par un poteau ou une poutre passe devant les fenêtres : elles sont derrière lui et ne le portent pas.
  if (supports.some(s => s.rang < 2 && points.some(p => ecart(p, s.boite) <= marge))) supports = supports.filter(s => s.rang < 2);
  return points.map(p => supports.map(s => ({ s, d: ecart(p, s.boite) })).filter(x => x.d <= marge).sort((a, b) => a.s.rang - b.s.rang || a.d - b.d || aireDe(a.s.boite) - aireDe(b.s.boite))[0]?.s ?? null);
}

// Un fil est continu : là où deux supports voisins le feraient sauter en profondeur, le plus court des deux tronçons suit l'autre.
// portes : support de chaque point ; placer(point, support) rend sa position 3D ; saut : écart toléré entre deux points voisins.
export function continu(points, portes, placer, saut) {
  const l = [...portes];
  for (let tour = 0; tour < l.length; tour++) {
    const g = []; l.forEach((s, i) => { if (g.length && g.at(-1).s === s) g.at(-1).b = i; else g.push({ s, a: i, b: i }); });
    const k = g.findIndex((x, i) => { if (!i) return false; const p = placer(points[g[i - 1].b], g[i - 1].s), q = placer(points[x.a], x.s); return p && q && Math.hypot(...p.map((v, j) => v - q[j])) > saut; });
    if (k < 0) break; const [x, y] = [g[k - 1], g[k]], [court, long] = x.b - x.a < y.b - y.a ? [x, y] : [y, x]; for (let i = court.a; i <= court.b; i++) l[i] = long.s;
  }
  return l;
}
