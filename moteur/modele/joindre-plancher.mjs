import { enveloppe } from './volume.mjs';
// Un plancher de porche touche le mur qu'il longe et le garde-corps qu'il porte : le contour lu sur la photo s'arrête avant eux quand des objets
// posés les cachent. Le long d'un mur il va droit : le coin rogné par le détourage est rétabli, si le contour est à peu près convexe. Module pur ; contour [x, -z].
// murs : [{ valeur, long: [z0, z1] }], parallèles à l'axe z (côtés) ; gardes : [{ valeur, long: [x0, x1], portee? }], face à la caméra (au fond) ; portee : jour comblé au plus, en mètres (un garde-corps
// tenu par ses poteaux est sûr de sa place : le plancher le rejoint même de loin).
// Rend le contour, inchangé si rien ne le demande.
export function joindrePlancher(contour, murs, gardes, metre, { jour = .9, frange = .35 } = {}) {
  let c = contour;
  const etendue = i => [Math.min(...c.map(p => p[i])), Math.max(...c.map(p => p[i]))];
  // Les sommets du bord sont poussés jusqu'à l'appui ; ceux du reste du contour ne bougent pas.
  const aire = l => Math.abs(l.reduce((t, [x, y], i) => { const [u, v] = l[(i + 1) % l.length]; return t + (x * v - u * y) / 2; }, 0));
  const pousser = (i, s, cible, portee = jour) => { const bord = s > 0 ? etendue(i)[1] : etendue(i)[0], ecart = (cible - bord) * s; if (ecart <= 1e-6 || ecart > portee * metre) return false; c = c.map(p => (bord - p[i]) * s <= frange * metre ? p.map((v, k) => k === i ? cible : v) : p); return true; };
  for (const m of murs) {
    const [x0, x1] = etendue(0), [d0, d1] = etendue(1), s = m.valeur < (x0 + x1) / 2 ? -1 : 1;
    if (!(Math.min(d1, -m.long[0]) - Math.max(d0, -m.long[1]) > .5 * (d1 - d0)) || !pousser(0, s, m.valeur)) continue;
    if (aire(c) > .8 * aire(enveloppe(c))) c = enveloppe([...c, [m.valeur, d0], [m.valeur, d1]]);
  }
  for (const g of gardes) {
    const [x0, x1] = etendue(0);
    if (Math.min(x1, g.long[1]) - Math.max(x0, g.long[0]) > .5 * Math.min(x1 - x0, g.long[1] - g.long[0])) pousser(1, 1, -g.valeur, g.portee);
  }
  return c;
}
