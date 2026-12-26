// Baguettes (nervures) posées sur un pan de toit plan et convexe, parallèles à la plus grande pente.
export function nervures(points, { pas = .45, largeur = .03, hauteur = .04 } = {}) {
  let n = [0, 0, 0]; // normale de Newell
  points.forEach(([x1, y1, z1], i) => { const [x2, y2, z2] = points[(i + 1) % points.length];
    n[0] += (y1 - y2) * (z1 + z2); n[1] += (z1 - z2) * (x1 + x2); n[2] += (x1 - x2) * (y1 + y2); });
  const ln = Math.hypot(...n); n = n.map(c => c / ln * (n[1] < 0 ? -1 : 1));
  const hl = Math.hypot(n[2], n[0]); if (hl < 1e-9) return []; // pan horizontal
  const h = [n[2] / hl, 0, -n[0] / hl], s = [n[1] * h[2] - n[2] * h[1], n[2] * h[0] - n[0] * h[2], n[0] * h[1] - n[1] * h[0]];
  const dot = (p, d) => p[0] * d[0] + p[1] * d[1] + p[2] * d[2];
  const q = points.map(p => ({ u: dot(p, h), v: dot(p, s) })), W = points.reduce((a, p) => a + dot(p, n), 0) / points.length;
  const P = (u, v, w) => [0, 1, 2].map(k => u * h[k] + v * s[k] + w * n[k]);
  const faces = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 5, 4], [2, 3, 7, 6]], out = [];
  for (let u0 = Math.min(...q.map(a => a.u)) + pas / 2; u0 <= Math.max(...q.map(a => a.u)); u0 += pas) {
    const vs = [];
    q.forEach((a, i) => { const b = q[(i + 1) % q.length];
      if (Math.abs(a.u - u0) < 1e-12) vs.push(a.v);
      if ((a.u - u0) * (b.u - u0) < 0) vs.push(a.v + (u0 - a.u) / (b.u - a.u) * (b.v - a.v)); });
    if (!vs.length || Math.max(...vs) - Math.min(...vs) <= .1) continue;
    const c = [];  // coins : bit(u) + 2 bit(v) + 4 bit(w)
    for (const w of [W, W + hauteur]) for (const v of [Math.min(...vs), Math.max(...vs)]) for (const u of [u0 - largeur / 2, u0 + largeur / 2]) c.push(P(u, v, w));
    for (const f of faces) out.push([c[f[0]], c[f[1]], c[f[2]]], [c[f[0]], c[f[2]], c[f[3]]]);
  }
  return out;
}
