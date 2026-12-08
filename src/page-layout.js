// Disposition personnalisée des pages : logique pure (sans DOM), testée dans test/page-layout.test.js.
// Tout reste local : la disposition est enregistrée dans le stockage du navigateur (voir page-customize.js).
export const LAYOUT_KEY = 'winterlight.layout.v1';
export const LAYOUT_VERSION = 1;
export const MAX_LAYOUT_BYTES = 64 * 1024;
export const MAX_IDS = 200;
export const DENSITIES = ['compact', 'normal', 'spacious'];
const ID_PATTERN = /^[\w:/.#@-]{1,120}$/;
const PAGE_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;
const ACCENT_PATTERN = /^#[0-9a-f]{6}$/i;

export const emptyPage = () => ({ hidden: [], order: [], density: 'normal', accent: null });
export const emptyLayout = () => ({ version: LAYOUT_VERSION, startPage: null, pages: {} });

function cleanIds(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  for (const id of list) {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) continue;
    seen.add(id);
    if (seen.size >= MAX_IDS) break;
  }
  return [...seen];
}

export function normalisePage(raw) {
  const page = emptyPage();
  if (!raw || typeof raw !== 'object') return page;
  page.hidden = cleanIds(raw.hidden);
  page.order = cleanIds(raw.order);
  if (DENSITIES.includes(raw.density)) page.density = raw.density;
  if (typeof raw.accent === 'string' && ACCENT_PATTERN.test(raw.accent)) page.accent = raw.accent.toLowerCase();
  return page;
}

export function isDefaultPage(page) {
  return !page || (!page.hidden.length && !page.order.length && page.density === 'normal' && !page.accent);
}

/** Valide une disposition brute. `pageIds` (facultatif) limite les pages connues ; le reste est ignoré. */
export function normaliseLayout(raw, pageIds = null) {
  const layout = emptyLayout();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return layout;
  const known = id => PAGE_PATTERN.test(id) && (!pageIds || pageIds.includes(id));
  if (typeof raw.startPage === 'string' && known(raw.startPage) && raw.startPage !== 'accueil') layout.startPage = raw.startPage;
  if (raw.pages && typeof raw.pages === 'object' && !Array.isArray(raw.pages)) {
    for (const [id, value] of Object.entries(raw.pages).slice(0, 40)) {
      if (!known(id)) continue;
      const page = normalisePage(value);
      if (!isDefaultPage(page)) layout.pages[id] = page;
    }
  }
  return layout;
}

/** Texte JSON → disposition ; texte trop gros ou corrompu → disposition par défaut. */
export function parseLayout(text, pageIds = null) {
  if (typeof text !== 'string' || text.length > MAX_LAYOUT_BYTES) return emptyLayout();
  try { return normaliseLayout(JSON.parse(text), pageIds); } catch { return emptyLayout(); }
}

export function serialiseLayout(layout, pageIds = null) {
  const text = JSON.stringify(normaliseLayout(layout, pageIds));
  return text.length > MAX_LAYOUT_BYTES ? JSON.stringify(emptyLayout()) : text;
}

export function loadLayout(storage, pageIds = null) {
  try { return parseLayout(storage?.getItem(LAYOUT_KEY) ?? '', pageIds); } catch { return emptyLayout(); }
}

export function saveLayout(storage, layout, pageIds = null) {
  try { storage?.setItem(LAYOUT_KEY, serialiseLayout(layout, pageIds)); return true; } catch { return false; }
}

/**
 * Ordre d'affichage : les blocs connus de `saved` d'abord (dans cet ordre), puis les blocs absents
 * de l'enregistrement (apparus depuis) dans leur ordre d'origine. Les identifiants inconnus sont ignorés.
 */
export function mergeOrder(saved, defaultIds) {
  const present = new Set(defaultIds);
  const result = [];
  for (const id of saved ?? []) if (present.has(id) && !result.includes(id)) result.push(id);
  for (const id of defaultIds) if (!result.includes(id)) result.push(id);
  return result;
}

/** Résultat à appliquer à une page : ordre complet et ensemble des blocs masqués (identifiants connus seulement). */
export function resolvePage(pageLayout, defaultIds) {
  const page = pageLayout ?? emptyPage();
  const known = new Set(defaultIds);
  return {
    order: mergeOrder(page.order, defaultIds),
    hidden: new Set(page.hidden.filter(id => known.has(id))),
    density: page.density,
    accent: page.accent
  };
}

// Modifications : chacune renvoie une nouvelle disposition (immuable), les pages par défaut étant retirées.
function withPage(layout, pageId, change) {
  const pages = { ...layout.pages };
  const current = pages[pageId] ?? emptyPage();
  const next = normalisePage({ ...current, ...change(current) });
  if (isDefaultPage(next)) delete pages[pageId]; else pages[pageId] = next;
  return { ...layout, pages };
}

export const setHidden = (layout, pageId, blockId, hidden) => withPage(layout, pageId, page => ({
  hidden: hidden ? [...new Set([...page.hidden, blockId])] : page.hidden.filter(id => id !== blockId)
}));

/** Déplace un bloc d'un cran parmi `group` (blocs de même parent, dans l'ordre courant). */
export function moveBlock(layout, pageId, defaultIds, blockId, delta, group = defaultIds) {
  const order = mergeOrder(layout.pages[pageId]?.order, defaultIds);
  const peers = order.filter(id => group.includes(id));
  const from = peers.indexOf(blockId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= peers.length) return layout;
  const next = order.slice();
  const a = next.indexOf(blockId), b = next.indexOf(peers[to]);
  [next[a], next[b]] = [next[b], next[a]];
  return withPage(layout, pageId, () => ({ order: next }));
}

export const setDensity = (layout, pageId, density) => withPage(layout, pageId, () => ({ density: DENSITIES.includes(density) ? density : 'normal' }));
export const setAccent = (layout, pageId, accent) => withPage(layout, pageId, () => ({ accent: ACCENT_PATTERN.test(accent ?? '') ? accent : null }));
export const resetPage = (layout, pageId) => withPage(layout, pageId, () => emptyPage());
export function setStartPage(layout, pageId, pageIds = null) {
  const start = pageId && PAGE_PATTERN.test(pageId) && (!pageIds || pageIds.includes(pageId)) && pageId !== 'accueil' ? pageId : null;
  return { ...layout, startPage: start };
}

/** Teinte lisible sur le bouton d'accent : texte sombre ou clair selon la luminance relative (WCAG). */
export function inkFor(hex) {
  if (!ACCENT_PATTERN.test(hex ?? '')) return '#0b1410';
  const [r, g, b] = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b > .179 ? '#0b1410' : '#ffffff';
}
