// Le port d'un conifère lu dans sa silhouette : un pin porte sa cime en haut d'un tronc nu, un sapin s'élargit jusqu'au pied. Module pur.
// Rend { pin, nu } : nu = part de la hauteur, en bas, où l'on ne voit que le tronc.
// caches : les masques des objets voisins. S'ils occupent la place où la ramure devrait être, le bas est caché et non nu.
export function port(masque, { tranches = 20, caches = [] } = {}) {
  const { w, plages: P } = masque, lignes = new Map(); let a = Infinity, b = -1;
  for (let i = 0; i < P.length; i += 2) for (let d = P[i], fin = P[i] + P[i + 1]; d < fin;) { const y = Math.floor(d / w), n = Math.min(fin, (y + 1) * w) - d; lignes.set(y, (lignes.get(y) ?? 0) + n); a = Math.min(a, y); b = Math.max(b, y); d += n; }
  const H = b - a + 1; if (H < tranches * 2) return { pin: false, nu: 0 };
  const l = Array.from({ length: tranches }, (_, k) => { let s = 0; const d = a + Math.floor(H * k / tranches), f = a + Math.floor(H * (k + 1) / tranches); for (let y = d; y < f; y++) s += lignes.get(y) ?? 0; return s / (f - d); });
  const max = l.slice().sort((p, q) => q - p)[1], large = l.map(v => v / max); let n = 0; while (n < tranches * .6 && large[tranches - 1 - n] < .36) n++;
  const cime = large.slice(0, tranches / 2).reduce((s, v) => s + v, 0), pied = large.slice(tranches / 2).reduce((s, v) => s + v, 0), nu = n / tranches;
  const pin = nu >= .15 && cime > pied * 1.05;
  return pin && partCachee(masque, caches, { y0: b + 1 - Math.round(H * nu), y1: b + 1, large: max }) > .4 ? { pin: false, nu: 0 } : { pin, nu };
}

// Sur les rangées du bas, part de la largeur de la cime (centrée sur l'arbre) prise par d'autres objets.
function partCachee({ w, plages: P }, caches, { y0, y1, large }) {
  if (!caches.length || y1 <= y0) return 0; let s = 0, n = 0; for (let i = 0; i < P.length; i += 2) if (Math.floor(P[i] / w) >= y0) { s += (P[i] % w + P[i + 1] / 2) * P[i + 1]; n += P[i + 1]; }
  if (!n) return 0; const x0 = Math.max(0, Math.round(s / n - large / 2)), x1 = Math.min(w, Math.round(s / n + large / 2)), pris = new Uint8Array((y1 - y0) * w);
  for (const { plages: Q } of caches) for (let i = 0; i < Q.length; i += 2) for (let k = Math.max(Q[i], y0 * w); k < Math.min(Q[i] + Q[i + 1], y1 * w); k++) pris[k - y0 * w] = 1;
  let c = 0; for (let y = 0; y < y1 - y0; y++) for (let x = x0; x < x1; x++) c += pris[y * w + x];
  return c / Math.max(1, (y1 - y0) * (x1 - x0));
}
