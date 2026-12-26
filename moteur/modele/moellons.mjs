// Maçonnerie de moellons : sur une face plane, des rangs de pierres irrégulières et bombées, en retrait l'une de l'autre par des joints
// sombres. o : coin bas gauche de la face ; u, v : ses directions ; n : vers l'extérieur ; L, H : ses dimensions ; unite : unités par mètre.
const TONS = [1.05, 1.38, 1.75], mel = (c, k) => { const g = (c[0] + c[1] + c[2]) / 3; return c.map(x => Math.round(Math.min(255, (x * .7 + g * .3) * k))); };

export function moellons({ o, u, v, n, L, H, couleur, graine = 1, unite = 1 }) {
  let g = graine * 2654435 % 2147483646 + 1; const r = () => (g = g * 16807 % 2147483647) / 2147483647; // jamais Math.random
  const P = (a, b, c) => [0, 1, 2].map(k => o[k] + u[k] * a + v[k] * b + n[k] * c), tas = TONS.map(() => []), joint = .014 * unite;
  // L'ordre des sommets suit la face : retourné si (u, v, n) est indirect.
  const direct = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2] > 0, tri = (t, a, b, c) => t.push(direct ? [a, b, c] : [a, c, b]);
  for (let y = 0; y < H - .04 * unite;) {
    let h = (.14 + r() * .1) * unite; if (H - y - h < .11 * unite) h = H - y;
    for (let x = 0; x < L - .03 * unite;) {
      let l = (.17 + r() * .22) * unite; if (L - x - l < .12 * unite) l = L - x;
      const t = tas[Math.floor(r() * TONS.length)], d = (.022 + r() * .03) * unite, coin = Math.min(l, h) * (.18 + r() * .14), a = x + joint / 2, b = x + l - joint / 2, c = y + joint / 2, e = y + h - joint / 2, j = () => (r() - .5) * joint;
      const bord = [[a + coin, c], [b - coin, c], [b, c + coin], [b, e - coin], [b - coin, e], [a + coin, e], [a, e - coin], [a, c + coin]].map(([p, q]) => [p + j(), q + j()]);
      const mx = (a + b) / 2, my = (c + e) / 2, face = bord.map(([p, q]) => P(mx + (p - mx) * .78, my + (q - my) * .72, d * (.8 + r() * .4))), pied = bord.map(([p, q]) => P(p, q, 0)), sommet = P(mx + j() * 3, my + j() * 3, d * 1.25);
      for (let i = 0; i < 8; i++) { const k = (i + 1) % 8; tri(t, pied[i], pied[k], face[k]); tri(t, pied[i], face[k], face[i]); tri(t, face[i], face[k], sommet); }
      x += l;
    }
    y += h;
  }
  return tas.map((triangles, i) => ({ couleur: mel(couleur, TONS[i]), rugosite: .95, triangles })).filter(p => p.triangles.length);
}
