// Crédit de chaque arête pour la caméra, d'après ce qu'elle borde dans l'inventaire. Module pur.
export const CREDIT_INCONNU = .3;
// carte : 0 inconnu, 1 bâti, 2 toit, 3 sans valeur (eau, sol, arbres).
export function crediter(segments, { carte, w, h }) {
  return segments.map(s => {
    const { a, b, longueur } = s, nx = -(b[1] - a[1]) / longueur, ny = (b[0] - a[0]) / longueur, vu = [0, 0, 0, 0]; let n = 0;
    for (let t = .1; t < .95; t += .1) for (const d of [-3, 0, 3]) {
      const x = Math.round(a[0] + (b[0] - a[0]) * t + nx * d), y = Math.round(a[1] + (b[1] - a[1]) * t + ny * d);
      if (x >= 0 && y >= 0 && x < w && y < h) { vu[carte[y * w + x]]++; n++; }
    }
    const toit = vu[2] > n * .3, credit = !n || vu[3] > n * .6 ? 0 : toit || vu[1] > n * .3 ? 1 : CREDIT_INCONNU;
    return { ...s, credit, ...(toit && credit ? { toit: true } : {}) };
  });
}
