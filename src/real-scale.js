// Le catalogue est construit à l'échelle des pièces de l'application (meubles d'environ une fois et demie
// la taille réelle). Dans un décor extérieur, vide ou autour d'une maison sur mesure, qui sont en mètres,
// l'objet posé est ramené à sa taille réelle. Les scènes déjà composées ne sont pas touchées.
const FACTOR = { furniture: .68, door: .68, frontdoor: .76, window: .8, toy: .7, tabletop: .75, house: 1.4 };
// Lustres et applications murales : la réduction les ferait paraître perdus sous un plafond.
const KEEP = new Set(['chandelier', 'antlerlamp', 'bed']);
const ROOMS = new Set(['fireplace', 'tree', 'cabin']);

export function insertScale(doc, type, params = {}) {
  const real = !ROOMS.has(doc.base) || doc.elements.some(element => element.type === 'customhouse');
  if (!real) return 1;
  if (type === 'furniture' && params.item === 'bed') return .75;
  return KEEP.has(params.item) ? 1 : FACTOR[type] ?? 1;
}
