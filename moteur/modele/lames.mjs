// Bardage, lambris, plancher : de vraies lames de bois posées sur une surface plane, à la couleur lue sur la photo.
// Module pur ; mêmes unités que le contour reçu.

const vecteur = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], scal = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unite = a => { const L = Math.hypot(...a) || 1; return a.map(v => v / L); };

// Morceaux intérieurs de la droite u = constante dans un contour quelconque (u, v), rangés par paires.
export function traversees(contour, u) {
  const l = []; contour.forEach(([a, p], i) => { const [b, q] = contour[(i + 1) % contour.length]; if ((a > u) !== (b > u)) l.push(p + (q - p) * (u - a) / (b - a)); });
  l.sort((a, b) => a - b); const r = []; for (let i = 0; i + 1 < l.length; i += 2) r.push([l[i], l[i + 1]]); return r;
}

// Repère d'une surface habillée : h en travers des lames, s le long, n vers le regard, et debut, le bord de la première.
export function repere(points, { vers = [0, 0, 0], sens = 'pente' } = {}) {
  let n = [0, 0, 0]; points.forEach((a, i) => { const b = points[(i + 1) % points.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); });
  if (Math.hypot(...n) < 1e-9) return null; n = unite(n); if (scal(n, vers.map((v, k) => v - points[0][k])) < 0) n = n.map(v => -v);
  let s; if (sens === 'niveau' && Math.abs(n[1]) < .98) s = unite([n[2], 0, -n[0]]);
  else if (sens === 'pente' && Math.abs(n[1]) < .98) s = unite([0, 1, 0].map((v, k) => v - n[k] * n[1]));
  else if (Array.isArray(sens)) s = unite(sens);
  else { let L = 0; points.forEach((a, i) => { const b = points[(i + 1) % points.length], d = b.map((v, k) => v - a[k]), l = Math.hypot(...d); if (l > L) { L = l; s = unite(d); } }); }
  const h = vecteur(s, n); return { h, s, n, debut: Math.min(...points.map(p => scal(p, h))) };
}
// points : contour 3D plan ; vers : point du côté visible ; sens : 'pente' (vertical sur un mur), 'niveau' (couché sur un mur), 'long' (le long du plus grand côté) ou une direction [x, y, z].
// profil « rond » : des rondins, au dos plat et au ventre en demi-cylindre aplati.
// Retourne trois paquets de triangles, un par nuance : un bardage réel n'est jamais uni.
export function lames(points, { vers = [0, 0, 0], pas = .14, jeu = .006, epaisseur = .012, sens = 'pente', trous = [], profil = 'plat', bombe = .12 } = {}) {
  const r = repere(points, { vers, sens }); if (!r) return []; const { h, s, n } = r, w = scal(points[0], n), plan = l => l.map(p => [scal(p, h), scal(p, s)]), c = plan(points), t = trous.map(plan), u = c.map(p => p[0]), paquets = [[], [], []];
  const pt = (a, b, d) => [0, 1, 2].map(k => a * h[k] + b * s[k] + (w + d) * n[k]);
  let avant = -1; for (let i = 0, a = Math.min(...u); a < Math.max(...u) - pas * .2; a += pas, i++) {
    const b = Math.min(Math.max(...u), a + pas) - jeu, m = (a + b) / 2; if (b - a < pas * .15) continue;
    let morceaux = traversees(c, m); for (const q of t) for (const [x, y] of traversees(q, m)) morceaux = morceaux.flatMap(([d, f]) => [[d, Math.min(f, x)], [Math.max(d, y), f]].filter(([d, f]) => f - d > .02));
    let teinte = (i * 7 + (i >> 2) * 3) % 5 % 3; if (teinte === avant) teinte = (teinte + 1) % 3; avant = teinte; // deux voisines ne se confondent jamais
    // Le bout suit la pente du contour : on relit la coupe au bord gauche et au bord droit de la lame.
    const g = traversees(c, a + 1e-4), r = traversees(c, b);
    for (const [d, f] of morceaux) {
      const bout = (l, v) => { const q = l.flat().sort((x, y) => Math.abs(x - v) - Math.abs(y - v))[0]; return q !== undefined && Math.abs(q - v) < pas * 2.5 && c.length && traversees(c, m).flat().some(x => Math.abs(x - v) < 1e-6) ? q : v; };
      const A = pt(a, bout(g, d), epaisseur), B = pt(b, bout(r, d), epaisseur), C = pt(b, bout(r, f), epaisseur), D = pt(a, bout(g, f), epaisseur), [E, F, G, H] = [[a, bout(g, d)], [b, bout(r, d)], [b, bout(r, f)], [a, bout(g, f)]].map(([x, y]) => pt(x, y, 0));
      if (profil === 'rond') {
        const rayon = Math.min((b - a) * .4, bombe), arc = Array.from({ length: 7 }, (_, j) => { const t = Math.PI * j / 6; return [a + (b - a) * (1 - Math.cos(t)) / 2, epaisseur + rayon * Math.sin(t)]; });
        for (let j = 0; j < 6; j++) { const [x, p] = arc[j], [y, q] = arc[j + 1], P = pt(x, bout(g, d), p), Q = pt(y, bout(r, d), q), R = pt(y, bout(r, f), q), T = pt(x, bout(g, f), p); paquets[teinte].push([P, Q, R], [P, R, T]); }
        // Le bout d'un rondin est coupé droit au bord (mur, coin, fenêtre) : une face plate le ferme jusqu'à la hauteur du ventre.
        // Sans elle, chaque ventre dessine une dent sur le bord, et les bouts alternent.
        const haut = epaisseur + rayon, bout_plat = (sa, sb) => { const q = [pt(a, sa, 0), pt(b, sb, 0), pt(b, sb, haut), pt(a, sa, haut)]; paquets[teinte].push([q[0], q[1], q[2]], [q[0], q[2], q[3]], [q[0], q[2], q[1]], [q[0], q[3], q[2]]); };
        const sMin = Math.min(...c.map(p => p[1])), sMax = Math.max(...c.map(p => p[1])); // seul le bord du mur est fermé ; une fenêtre garde sa tranche, qu'elle n'obstrue pas
        if (d <= sMin + 1e-6) bout_plat(bout(g, d), bout(r, d)); if (f >= sMax - 1e-6) bout_plat(bout(g, f), bout(r, f));
        continue;
      }
      paquets[teinte].push([A, B, C], [A, C, D], ...(jeu > 0 ? [[E, A, D], [E, D, H], [B, F, G], [B, G, C]] : []), [D, C, G], [D, G, H], [E, F, B], [E, B, A]); // sans joint, les tranches longues sont cachées
    }
  }
  return paquets;
}
