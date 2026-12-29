// Le focus est-il dans une saisie de texte ? Une liste, un curseur ou une case ne doivent pas
// bloquer Annuler, Rétablir ni Dupliquer.
const NOT_TEXT = new Set(['button', 'checkbox', 'color', 'file', 'radio', 'range', 'reset', 'submit']);
export function isTextEntry(node) {
  if (!node) return false;
  if (node.isContentEditable || node.tagName === 'TEXTAREA') return true;
  return node.tagName === 'INPUT' && !NOT_TEXT.has(node.type);
}
// Les lettres seules (G, R, S…) restent aussi à la liste déroulante : elles y choisissent une entrée.
export const takesLetters = node => isTextEntry(node) || node?.tagName === 'SELECT';
