// Langues de l'éditeur : tout texte affiché ou lu (contenu, info-bulles, libellés d'accessibilité) qui
// figure au dictionnaire est traduit à son arrivée dans la page. Les noms donnés par l'utilisateur sont laissés.
import { language, t } from '../i18n.js';

const ATTRIBUTES = ['title', 'aria-label', 'placeholder'];
const SKIP = '[data-i18n-skip], .ed-row-name, .ed-scene-name, .ed-model-name, .sb-card strong, .ai-md, script, style, textarea, pre';

// Texte traduit en gardant les blancs autour ; inchangé s'il n'est pas au dictionnaire.
export function translated(source, translate = t) {
  const trimmed = source.trim();
  if (!trimmed) return source;
  // « Nom — description » : chaque moitié a sa propre entrée au dictionnaire.
  let result = translate(trimmed);
  if (result === trimmed && trimmed.includes(' — ')) result = trimmed.split(' — ').map(part => translate(part)).join(' — ');
  return result === trimmed ? source : source.replace(trimmed, () => result);
}

export function translateLive(root) {
  if (language() === 'fr') return;
  const written = new WeakMap();
  const text = node => {
    if (node.parentElement?.closest(SKIP) || written.get(node) === node.nodeValue) return;
    const next = translated(node.nodeValue);
    if (next !== node.nodeValue) { written.set(node, next); node.nodeValue = next; }
  };
  const attribute = (element, name) => {
    const value = element.getAttribute(name);
    if (value === null || element.closest('[data-i18n-skip]')) return;
    const done = written.get(element) ?? {};
    if (done[name] === value) return;
    const next = translated(value);
    if (next !== value) { done[name] = next; written.set(element, done); element.setAttribute(name, next); }
  };
  const tree = node => {
    if (node.nodeType === 3) { text(node); return; }
    if (node.nodeType !== 1) return;
    for (const name of ATTRIBUTES) attribute(node, name);
    for (const child of node.childNodes) tree(child);
  };
  tree(root);
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'childList') record.addedNodes.forEach(tree);
      else if (record.type === 'characterData') text(record.target);
      else attribute(record.target, record.attributeName);
    }
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
}
