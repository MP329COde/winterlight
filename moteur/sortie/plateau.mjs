// Dessus de table en planches mates. Le bois des tables de l'application est verni : vu en biais, il renvoie l'environnement et sort presque blanc.
// Dimensions du plateau dans le meuble natif, avant mise à l'échelle : [longueur, profondeur, hauteur du dessus].
const DESSUS = { diningtable: [1.9, .92, .76], coffeetable: [1.1, .6, .42] };
const boite = (x0, x1, y0, y1, z0, z1) => { const q = (a, b, c, d) => [[a, b, c], [a, c, d]]; const A = [x0, y0, z1], B = [x1, y0, z1], C = [x1, y1, z1], D = [x0, y1, z1], E = [x0, y0, z0], F = [x1, y0, z0], G = [x1, y1, z0], I = [x0, y1, z0]; return [...q(A, B, C, D), ...q(F, E, I, G), ...q(E, A, D, I), ...q(B, F, G, C), ...q(D, C, G, I)]; };
// Rend { pieces, haut } (origine au centre bas du dessus, axes du meuble), ou null si ce meuble n'a pas de plateau connu.
export function plateau(item, echelle, couleur) {
  const d = DESSUS[item]; if (!d) return null; const l = d[0] * echelle[0] + .006, p = d[1] * echelle[2] + .006, n = Math.max(3, Math.min(9, Math.round(p / .15))), tons = [1, 1.1, .9], jeu = .0015;
  const pieces = tons.map((k, j) => ({ couleur: couleur.map(v => Math.min(250, v * k)), rugosite: 1, triangles: Array.from({ length: n }, (_, i) => i).filter(i => (i * 5 + 1) % 3 === j).flatMap(i => boite(-l / 2, l / 2, 0, .006, -p / 2 + i * p / n + jeu, -p / 2 + (i + 1) * p / n - jeu)) })).filter(p => p.triangles.length);
  return { pieces, haut: d[2] * echelle[1] };
}
