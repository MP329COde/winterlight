// Recherche dans les réglages : « neige » ou « bougie » mène au bon endroit. Logique pure ;
// l'index est construit depuis la page (src/features-ui.js), donc dans la langue affichée.
export const normalize = text => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase().replace(/[’']/g, ' ').replace(/\s+/g, ' ').trim();

/** entries : [{ title, extra, ... }]. Tous les mots doivent être présents ; le titre prime. */
export function searchSettings(entries, query, limit = 8) {
  // Pluriel simple : « bougies » trouve « bougie » et inversement.
  const words = normalize(query).split(' ').filter(Boolean).map(word => word.length > 3 ? word.replace(/s$/, '') : word);
  if (!words.length || words.join('').length < 2) return [];
  return entries.map((entry, order) => {
    const title = normalize(entry.title), all = `${title} ${normalize(entry.extra)}`;
    if (!words.every(word => all.includes(word))) return null;
    const score = words.reduce((sum, word) => sum + (title.startsWith(word) ? 3 : title.includes(word) ? 2 : 0), 0);
    return { entry, score, order };
  }).filter(Boolean).sort((a, b) => b.score - a.score || a.order - b.order).slice(0, limit).map(item => item.entry);
}
