// Un garde-corps de face borde son plancher : devant lui, sur sa longueur, il n'y a pas de plancher. Module pur.
// contour : [[x, profondeur]] (profondeur positive devant la caméra) ; rail : { x: [a, b], profondeur, y } ; y : dessus du plancher.
export function retenirAuGardeCorps(contour, y, rail, metre) {
  const [a, b] = rail.x, jeu = .1 * metre, limite = rail.profondeur - jeu;
  if (b - a < 1.5 * metre || rail.y - y < -.25 * metre || rail.y - y > .5 * metre) return contour;
  if (Math.min(...contour.map(p => p[1])) > limite - .3 * metre) return contour;
  // Aucun plancher au-delà du garde-corps : il en ferme le fond, et ce qui est devant lui est bien le plancher.
  if (Math.max(...contour.map(p => p[1])) < rail.profondeur + .3 * metre) return contour;
  // Un bout de plancher qui dépasse de peu le dernier poteau lui appartient encore.
  const xs = contour.map(p => p[0]), g = a - Math.min(...xs) < .9 * metre ? Math.min(...xs) : a, d = Math.max(...xs) - b < .5 * metre ? Math.max(...xs) : b, r = [];
  contour.forEach((p, i) => {
    const q = contour[(i + 1) % contour.length], dedans = x => x >= g - 1e-9 && x <= d + 1e-9, pousse = ([x, z]) => [x, dedans(x) ? Math.max(z, limite) : z];
    r.push(pousse(p));
    const coupes = [g, d].map(x => (x - p[0]) / (q[0] - p[0])).filter(t => t > 1e-6 && t < 1 - 1e-6).sort((s, t) => s - t);
    for (const t of coupes) {
      const m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], sens = Math.sign(q[0] - p[0]), bord = Math.abs(m[0] - g) < Math.abs(m[0] - d) ? g : d, entre = bord === g ? sens > 0 : sens < 0, avant = [m[0], m[1]], sur = [m[0], Math.max(m[1], limite)];
      r.push(...(entre ? [avant, sur] : [sur, avant]));
    }
  });
  return r.filter((p, i) => { const q = r[(i + 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });
}
// La rambarde qui borde ce plancher s'y pose : ses barreaux descendent jusqu'à lui, sa main courante ne bouge pas.
export function poserSurPlancher(ligne, y, metre) {
  const jour = ligne.points[0][1] - y; if (!(jour > .05 * metre && jour < .4 * metre) || ligne.points.some(p => Math.abs(p[1] - ligne.points[0][1]) > .02)) return false;
  ligne.points = ligne.points.map(([x, , z]) => [x, y, z]); ligne.hauteur += jour; return true;
}
