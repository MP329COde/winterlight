// Traduction de l'interface. Le français est la langue source : chaque
// dictionnaire associe un texte français à sa traduction, ce qui évite de
// dupliquer le gabarit HTML. Un texte absent reste en français.
// Les dictionnaires sont chargés à la demande : seule la langue active est
// téléchargée et analysée.
const loaders = {
  en: () => import('./locales/en.json'), es: () => import('./locales/es.json'), de: () => import('./locales/de.json'),
  it: () => import('./locales/it.json'), pt: () => import('./locales/pt.json'), zh: () => import('./locales/zh.json'),
  ja: () => import('./locales/ja.json')
};

export const LANGUAGE_NAMES = {
  fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', it: 'Italiano', pt: 'Português', zh: '简体中文', ja: '日本語'
};
const dictionaries = { fr: {} };
const SUPPORTED = ['fr', ...Object.keys(loaders)];
const ATTRIBUTES = ['aria-label', 'title', 'placeholder'];
const sources = new WeakMap();
let current = 'fr';

export function resolveLanguage(setting, preferred = globalThis.navigator?.languages ?? []) {
  if (setting && setting !== 'auto' && SUPPORTED.includes(setting)) return setting;
  for (const tag of preferred) {
    const base = String(tag).toLowerCase().split('-')[0];
    if (SUPPORTED.includes(base)) return base;
  }
  return 'en';
}

/** Charge le dictionnaire d'une langue (sans effet si déjà chargé). */
export async function ensureLanguage(language) {
  if (dictionaries[language] || !loaders[language]) return;
  try { dictionaries[language] = (await loaders[language]()).default; }
  catch { dictionaries[language] = {}; }
}

/** Enregistre un dictionnaire déjà chargé (tests, préchargement). */
export function registerLanguage(language, dictionary) { dictionaries[language] = dictionary; }

export function isLoaded(language) { return !!dictionaries[language]; }

export function setLanguage(language) {
  current = SUPPORTED.includes(language) ? language : 'fr';
  if (globalThis.document) document.documentElement.lang = current === 'zh' ? 'zh-Hans' : current;
  return current;
}

export function language() { return current; }

/** Traduit un texte source ; `{nom}` est remplacé par `vars.nom`. */
export function t(text, vars) {
  let result = dictionaries[current]?.[text] ?? text;
  if (vars) result = result.replace(/\{(\w+)\}/g, (match, key) => key in vars ? String(vars[key]) : match);
  return result;
}

/** Nombre formaté selon la langue (séparateurs, unités). */
export function number(value, options) {
  return new Intl.NumberFormat(current === 'zh' ? 'zh-CN' : current, options).format(value);
}

function translateText(node) {
  if (!sources.has(node)) sources.set(node, node.nodeValue);
  const source = sources.get(node);
  const trimmed = source.trim();
  if (!trimmed) return;
  const translated = t(trimmed);
  const next = translated === trimmed ? source : source.replace(trimmed, translated);
  if (node.nodeValue !== next) node.nodeValue = next;
}

/** Traduit le texte statique et les attributs accessibles d'un sous-arbre. */
export function translateTree(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.parentElement?.closest('[data-i18n-skip], script, style, output')
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) translateText(node);
  for (const element of root.querySelectorAll(ATTRIBUTES.map(name => `[${name}]`).join(','))) {
    for (const name of ATTRIBUTES) {
      if (!element.hasAttribute(name)) continue;
      const key = `i18n${name.replace(/(^|-)(\w)/g, (_, __, c) => c.toUpperCase())}`;
      element.dataset[key] ??= element.getAttribute(name);
      element.setAttribute(name, t(element.dataset[key]));
    }
  }
}
