// Raccourcis à une touche, modifiables dans les paramètres. Logique pure.
export const KEY_ACTIONS = {
  translate: ['Poignée : déplacer', 'g'], rotate: ['Poignée : tourner', 'r'], scale: ['Poignée : mettre à l’échelle', 's'],
  focus: ['Cadrer la sélection', 'f'], hide: ['Masquer ou afficher la sélection', 'h'], lock: ['Verrouiller / déverrouiller', 'l'],
  preview: ['Caméra du précalcul', 'p'], compare: ['Avant / après (maintenir)', 'b'], catalog: ['Catalogue de modèles', 'm'],
  left: ['Masquer ou afficher la bibliothèque', '['], right: ['Masquer ou afficher l’inspecteur', ']']
};
export const DEFAULT_KEYS = Object.freeze(Object.fromEntries(Object.entries(KEY_ACTIONS).map(([id, [, key]]) => [id, key])));

// Une seule touche visible ; « ? » reste à l'aide, l'espace aux boutons.
export const usableKey = key => typeof key === 'string' && key.length === 1 && key.trim() === key && key !== '?' && key === key.toLowerCase();

export function sanitizeKeys(input) {
  const result = { ...DEFAULT_KEYS };
  for (const id of Object.keys(DEFAULT_KEYS)) if (usableKey(input?.[id])) result[id] = input[id];
  // Deux actions sur la même touche : réglage incohérent, on revient aux touches d'origine.
  return new Set(Object.values(result)).size === Object.keys(result).length ? result : { ...DEFAULT_KEYS };
}

// Donne une touche à une action ; celle qui l'avait reçoit l'ancienne.
export function assignKey(keys, id, key) {
  if (!usableKey(key) || !(id in DEFAULT_KEYS)) return keys;
  const other = Object.keys(keys).find(name => name !== id && keys[name] === key);
  return { ...keys, [id]: key, ...(other ? { [other]: keys[id] } : {}) };
}

export const actionOf = (keys, key) => Object.keys(keys).find(id => keys[id] === String(key).toLowerCase()) ?? null;
export const keyName = (keys, id) => keys[id].toUpperCase();
