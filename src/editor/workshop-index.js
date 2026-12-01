// Index de l'atelier des modèles (module pur, sans DOM) : toutes les familles de composants du décor
// (COMPONENT_FAMILIES) et les sapins, groupés par catégorie, avec une recherche insensible aux accents.
// workshopEntries(labels) → [{ id, label, category, keywords }] ; groupWorkshopEntries(entries, query) → [{ category, items }]

export const TREES_ENTRY = 'trees';
export const WORKSHOP_CATEGORIES = ['Cheminée', 'Pièce', 'Sapin', 'Ciel', 'Extérieur'];
const OTHER_CATEGORY = 'Autres';

// Familles par catégorie, dans l'ordre d'affichage. « trees » désigne l'atelier des sapins (content/trees).
const MEMBERS = {
  'Cheminée': ['hearthModel', 'flameModel', 'logModel', 'basketModel', 'candleModel', 'garlandModel'],
  'Pièce': ['floorModel', 'wallModel', 'baseboardModel', 'rugModel', 'seatModel', 'lampModel', 'giftModel'],
  'Sapin': [TREES_ENTRY, 'treeStandModel'],
  'Ciel': ['cloudModel', 'auroraModel', 'flakeModel'],
  'Extérieur': ['rockModel', 'ridgeModel']
};
const CATEGORY_OF = Object.fromEntries(Object.entries(MEMBERS).flatMap(([category, ids]) => ids.map(id => [id, category])));

// Minuscules, sans accents ni signes diacritiques, espaces réduits : « Cheminée » ≈ « cheminee ».
export function normalizeSearch(text) {
  return String(text ?? '').normalize('NFD').replace(/\p{M}+/gu, '').replace(/[’']/g, ' ').toLowerCase().replace(/\s+/g, ' ').trim();
}

// labels : { familyId: libellé } (par exemple COMPONENT_FAMILIES) ; treesLabel : libellé de l'atelier des sapins.
// Une famille sans catégorie connue va dans « Autres » (signalé par les tests).
export function workshopEntries(labels, { treesLabel = 'Sapins' } = {}) {
  const all = { [TREES_ENTRY]: treesLabel, ...labels };
  const order = Object.keys(all);
  const ids = [...new Set([...Object.values(MEMBERS).flat(), ...order])].filter(id => id in all);
  return ids.map(id => {
    const category = CATEGORY_OF[id] ?? OTHER_CATEGORY;
    const label = all[id];
    const keywords = normalizeSearch([label, category, id === TREES_ENTRY ? 'sapin arbre' : id.replace(/Model$/, '')].join(' '));
    return { id, label, category, keywords };
  });
}

// Filtre par libellé, catégorie ou identifiant, puis regroupe dans l'ordre des catégories (vides omises).
export function groupWorkshopEntries(entries, query = '') {
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  const matching = entries.filter(entry => words.every(word => entry.keywords.includes(word)));
  const categories = [...WORKSHOP_CATEGORIES, OTHER_CATEGORY];
  return categories
    .map(category => ({ category, items: matching.filter(entry => entry.category === category) }))
    .filter(group => group.items.length);
}
