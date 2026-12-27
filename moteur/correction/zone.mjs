// Un défaut signalé par l'utilisateur est un contour tracé sur la photo (points de 0 à 1). La sélection s'accroche aux
// objets reconnus qu'il vise, et les corrections portent sur la zone, jamais sur un identifiant : un nouveau calcul les renumérote.
import { aire, commun, compresser, contour } from '../inventaire/masques.mjs';

const FONDS = new Set(['ciel', 'forêt', 'terrain', 'neige au sol', 'montagne', 'colline', 'relief']);
export const ACTIONS = ['retirer', 'rechercher', 'matiere'];

export function lireZone(z) {
  const points = z?.points;
  if (!Array.isArray(points) || points.length < 3 || points.length > 400 || !points.every(p => Array.isArray(p) && p.length === 2 && p.every(v => Number.isFinite(v) && v >= 0 && v <= 1))) throw new Error('Contour de défaut invalide.');
  return points;
}

export function masquePolygone(points, w, h) {
  const bits = new Uint8Array(w * h), P = points.map(([x, y]) => [x * w, y * h]);
  for (let y = 0; y < h; y++) {
    const c = y + .5, croise = P.flatMap(([ax, ay], i) => { const [bx, by] = P[(i + 1) % P.length]; return (ay <= c) === (by <= c) ? [] : [ax + (c - ay) / (by - ay) * (bx - ax)]; }).sort((a, b) => a - b);
    for (let i = 0; i + 1 < croise.length; i += 2) for (let x = Math.max(0, Math.ceil(croise[i] - .5)); x < Math.min(w, croise[i + 1] - .5); x++) bits[y * w + x] = 1;
  }
  return compresser(bits, w, h);
}

// Objets visés : ceux dont une bonne part est entourée, ou qui remplissent l'essentiel d'un petit contour. Les fonds ne sont pris que seuls.
export function elementsDeZone(elements, masques, zone) {
  const za = aire(zone); if (!za) return [];
  const pris = elements.flatMap(e => {
    const m = masques[e.id]; if (!m) return [];
    const c = commun(m, zone), a = aire(m); if (!c) return [];
    const dedans = c / a, rempli = c / za;
    return dedans >= .4 || rempli >= .6 && a < 6 * za ? [{ e, dedans, rempli }] : [];
  });
  const objets = pris.filter(p => !FONDS.has(p.e.type));
  return (objets.length ? objets : pris).sort((a, b) => b.dedans - a.dedans).slice(0, 24).map(p => p.e);
}

// Éléments de la scène construits pour ces objets : « id » et ses parties « id-… ».
export const dansLaScene = (scene, ids) => scene.filter(o => ids.some(id => o.id === id || o.id.startsWith(`${id}-`) && !/^\d+$/.test(o.id.slice(id.length + 1))));

export const contours = (elements, masques) => elements.map(e => ({ id: e.id, type: e.type, contour: contour(masques[e.id], 3).map(([x, y]) => [Math.round(x / masques[e.id].w * 1e4) / 1e4, Math.round(y / masques[e.id].h * 1e4) / 1e4]) }));
