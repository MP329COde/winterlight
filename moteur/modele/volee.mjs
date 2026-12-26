// Escalier d'intérieur ouvert : des marches entre deux limons, et le jour qui passe entre elles. Le type natif est un bloc plein,
// juste pour des marches de perron. points : [bas, haut] ; même unité pour tout. Module pur.
function bloc(coins) { const [a, b, c, d, e, f, g, h] = coins; return [[a, b, c], [a, c, d], [e, g, f], [e, h, g], [a, e, f], [a, f, b], [b, f, g], [b, g, c], [c, g, h], [c, h, d], [d, h, e], [d, e, a]]; }

export function voleeOuverte(points, largeur, marches, { epaisseur = .045, limon = .05, retombee = .26, central = false } = {}) {
  const [b, h] = points, L = Math.hypot(h[0] - b[0], h[2] - b[2]) || 1, u = [(h[0] - b[0]) / L, (h[2] - b[2]) / L], n = [-u[1], u[0]], H = h[1] - b[1], pt = (t, s, y) => [b[0] + u[0] * t + n[0] * s, b[1] + y, b[2] + u[1] * t + n[1] * s];
  const pas = L / marches, monte = H / marches, w = largeur / 2 - limon, plats = [], cotes = [];
  for (let i = 0; i < marches; i++) { const y = monte * (i + 1), t0 = pas * i - .02, t1 = pas * (i + 1) + .02; plats.push(...bloc([pt(t0, -w, y - epaisseur), pt(t1, -w, y - epaisseur), pt(t1, w, y - epaisseur), pt(t0, w, y - epaisseur), pt(t0, -w, y), pt(t1, -w, y), pt(t1, w, y), pt(t0, w, y)])); }
  // Une seule poutre au milieu, sous les marches, ou un limon mince de chaque côté.
  for (const [p, q] of central ? [[-.09, .09]] : [[-w - limon, -w], [w, w + limon]]) { const sous = (central ? .34 : retombee) - monte / 2, bas = t => Math.max(0, H * t / L - sous), haut = t => central ? Math.max(.02, H * t / L - epaisseur) : H * t / L + monte * .75; 
    // Coupé à plat au sol, il garde ailleurs toute son épaisseur : un morceau au pied, un autre au-dessus.
    const pied = Math.min(L * .5, Math.max(0, sous * L / H)), top = t => Math.min(H, haut(t)); for (const [t, f] of pied > .01 ? [[0, pied], [pied, L]] : [[0, L]]) cotes.push(...bloc([pt(t, p, bas(t)), pt(f, p, bas(f)), pt(f, q, bas(f)), pt(t, q, bas(t)), pt(t, p, top(t)), pt(f, p, top(f)), pt(f, q, top(f)), pt(t, q, top(t))])); }
  return { marches: plats, limons: cotes };
}
