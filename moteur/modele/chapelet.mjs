// Une guirlande lointaine n'est vue que par ses ampoules, chacune à part : le plus long chemin dans un morceau du masque n'en couvre qu'un bout.
// Ses fils sont alors les chapelets formés d'une ampoule à la suivante, de gauche à droite. Module pur.
import { aire, morceaux } from '../inventaire/masques.mjs';

const mediane = l => [...l].sort((a, b) => a - b)[l.length >> 1];
const milieu = m => { let su = 0, sv = 0, n = 0; for (let k = 0; k < m.plages.length; k += 2) for (let i = m.plages[k]; i < m.plages[k] + m.plages[k + 1]; i++) { su += i % m.w; sv += Math.floor(i / m.w); n++; } return [su / n, sv / n]; };
// Les ampoules du masque : { points, ecart (au plus proche voisin, médian), diametre }, ou null quand il n'est pas fait d'ampoules séparées.
export function ampoulesSeparees(masque) {
  const l = morceaux(masque, 25); if (l.length < 12) return null;
  const a = mediane(l.map(aire)), petits = l.filter(m => aire(m) <= 3 * a); if (petits.length < 12 || petits.length < .75 * l.length) return null;
  const points = l.map(milieu), ecart = mediane(points.map(p => Math.min(...points.filter(q => q !== p).map(q => Math.hypot(p[0] - q[0], p[1] - q[1]))))), diametre = 2 * Math.sqrt(a / Math.PI);
  // Des feuilles ou des miettes serrées ne sont pas des ampoules : entre deux ampoules il reste du vide.
  return ecart > 1.4 * diametre ? { points, ecart, diametre } : null;
}
// Fils [{ points, epaisseur }] : d'une ampoule à la suivante vers la droite, de préférence à même hauteur, sans sauter un grand vide.
export function chapelets(masque, { max = 3, ampoules = ampoulesSeparees(masque) } = {}) {
  if (!ampoules) return [];
  const { ecart, diametre } = ampoules, reste = [...ampoules.points].sort((p, q) => p[0] - q[0]), l = [];
  while (reste.length) {
    const c = [reste.shift()];
    for (;;) {
      const [u, v] = c.at(-1); let mieux = -1, cout = 4 * ecart;
      reste.forEach(([x, y], i) => { const k = Math.hypot(x - u, 2 * (y - v)); if (x > u && k < cout) { mieux = i; cout = k; } });
      if (mieux < 0) break; c.push(...reste.splice(mieux, 1));
    }
    if (c.length >= 5) l.push(c);
  }
  // Une ampoule sur deux suffit à un long fil, ses bouts gardés : l'application accepte peu de points.
  return l.sort((a, b) => b.length - a.length).slice(0, max).map(c => { const pas = Math.ceil((c.length - 1) / 27); return { points: c.filter((_, i) => i % pas === 0 || i === c.length - 1), epaisseur: diametre, chapelet: true }; });
}
