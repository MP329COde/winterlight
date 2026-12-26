// Recommandation de nouveaux modèles de décor, d’après les choix les plus utilisés.
// Module pur (sans DOM) : l’application lit et écrit le stockage, ce module calcule.
//  - recordUsage : compte les choix courants (familles du décor, sapin, scène) ;
//  - recommend : propose les choix jamais vus qui ressemblent aux plus utilisés ;
//  - les étiquettes (tags) viennent des libellés et identifiants, avec quelques exceptions explicites.
import { BUILTIN_DECOR_MODELS } from './component-models.js';
import { t } from './i18n.js';

export const USAGE_KEY = 'winterlight.usage.v1';
export const SEEN_KEY = 'winterlight.seen.v1';
export const USAGE_CAP = 500;
export const RECOMMEND_LIMIT = 5;
const PER_FAMILY_LIMIT = 2;

// Mots-clés (sans accents, minuscules) qui donnent une étiquette à partir du libellé ou de l’identifiant.
const KEYWORDS = [
  ['rustique', /rustique|chalet|rondin|moellon|crepi|grange|caisse|vieux|sechee/],
  ['bois', /bois|chene|noyer|bouleau|parquet|lame|lambris|osier|panier|buche|rondin|planche|panneau|flotte|bouleau|yule/],
  ['pierre', /pierre|granit|calcaire|moellon|ardoise|dallage|galet|schiste|marbre|tomette|terre cuite|brique/],
  ['blanc', /blanc|blanche|creme|platre|chaux|badigeon|faience|peinte/],
  ['classique', /classique|moulur|damasse|jouy|raye|velours|cierge|eglise|origine|georg|manteau|tenture|bouclee|medaillon|laine|tapis|sofa|fauteuil|canape/],
  ['moderne', /moderne|beton|cire|cristal|tadelakt|mosaique|ciment|etoile|banche|poudre|fine|fresque|dalle/],
  ['chaud', /chaud|ambre|laiton|cuivre|feu|flamme|braise|couvant|flambee|rouge|orange|pourpre|fauve|bouleau|poele|fonte noire|elance|sapin|houx|baie|bougie|cire|vitrine|porte/],
  ['froid', /froid|verre|glace|acier|zinc|fer|fonte|glace|depoli|lumineux|vert|arc|bleu|noir/],
  ['metal', /laiton|cuivre|fonte|acier|fer|zinc|porte-buches|cloche|argent|or\b/],
  ['textile', /laine|velours|tapis|moquette|tenture|tissu|coussin|franges|canape|sofa|fauteuil|bouclee|pile/],
  ['rustique-doux', /croisillon|plaine|ondul|colline/],
  ['gaie', /gaie|fete|paquet|sachet|rubans|enrubann|flocons|duveteux|lanterne|vitree/],
  ['luxe', /marbre|veine|sculpt|ouvrage|mouluree|dore|cierge|cristal/],
];

// Exceptions explicites, quand le libellé ne suffit pas (ou pour les exemples de référence).
const OVERRIDES = {
  hearthModel: { chalet: ['rustique', 'bois', 'pierre'], georgian: ['classique', 'blanc'], concrete: ['moderne'], stove: ['froid', 'metal', 'rustique'], oak: ['bois', 'classique'], brick: ['rustique', 'pierre', 'chaud'] },
  flameModel: { wood: ['rustique', 'chaud', 'bois'], low: ['chaud', 'rustique'], lively: ['chaud', 'gaie'] },
  flakeModel: { flakes: ['gaie', 'classique'], powder: ['froid', 'moderne'], crystals: ['froid', 'moderne', 'luxe'] },
  cloudModel: { bank: ['froid'], cirrus: ['froid', 'moderne'], billows: ['classique'] },
  auroraModel: { curtains: ['froid', 'moderne'], arc: ['froid', 'classique'], ribbons: ['chaud', 'gaie'] },
  candleModel: { pillars: ['chaud', 'classique'], tapers: ['metal', 'classique', 'luxe'], candlesticks: ['metal', 'luxe', 'classique'], votives: ['chaud', 'rustique'], cierges: ['classique', 'luxe'], warmers: ['chaud', 'metal'], lantern: ['froid', 'metal', 'moderne'], threearm: ['metal', 'luxe'] },
  garlandModel: { fir: ['rustique', 'bois', 'chaud'], berries: ['rustique', 'chaud', 'gaie'], eucalyptus: ['moderne', 'froid', 'blanc'], citrus: ['rustique', 'chaud', 'bois'], velvet: ['classique', 'chaud'], bells: ['classique', 'gaie', 'metal'], baubles: ['gaie', 'classique'], snowy: ['froid', 'blanc'], wire: ['metal', 'froid', 'moderne'] },
  treeTrimModel: { mix: ['classique'], candy: ['gaie'], nordic: ['rustique', 'bois'], crystal: ['froid', 'blanc'], bells: ['classique', 'metal'], gingerbread: ['gaie', 'chaud'] },
  treeGarlandModel: { ribbon: ['classique'], beads: ['classique', 'metal'], tinsel: ['gaie', 'metal'], popcorn: ['rustique', 'gaie'], paperchain: ['gaie'], pompoms: ['gaie', 'chaud'], oranges: ['rustique', 'chaud'], bells: ['classique', 'metal'] },
  treeTopperModel: { star: ['classique'], starburst: ['metal'], snowflake: ['froid', 'blanc'], angel: ['classique', 'blanc'], spire: ['classique'], bow: ['chaud', 'gaie'] },
  logModel: { stack: ['rustique', 'bois'], crossed: ['rustique', 'bois'], kindling: ['rustique', 'bois', 'chaud'], birch: ['blanc', 'bois', 'rustique'], yulelog: ['rustique', 'chaud', 'gaie'], split: ['rustique', 'bois'], driftwood: ['froid', 'bois', 'blanc'] },
  basketModel: { wicker: ['rustique', 'bois', 'classique'], iron: ['metal', 'froid', 'moderne'], crate: ['rustique', 'bois'] },
  giftModel: { parcel: ['gaie', 'classique'], hatbox: ['classique', 'luxe'], pouch: ['gaie', 'moderne'] },
  rugModel: { woven: ['classique', 'textile'], oval: ['classique', 'textile'], runner: ['rustique', 'textile'] },
  seatModel: { sofa: ['classique', 'textile'], armchair: ['classique', 'textile', 'luxe'], bench: ['rustique', 'bois'] },
  lampModel: { frosted: ['froid', 'moderne', 'blanc'], brass: ['metal', 'chaud', 'classique'], lantern: ['rustique', 'metal'] },
  floorModel: { classic: ['bois', 'classique'], herringbone: ['bois', 'classique'], wideplanks: ['bois', 'rustique'], checker: ['classique', 'blanc'], terracotta: ['rustique', 'chaud', 'pierre'], slate: ['pierre', 'froid', 'moderne'], flagstone: ['pierre', 'rustique'], marble: ['pierre', 'luxe', 'blanc'], concrete: ['moderne', 'froid'], carpet: ['textile', 'chaud'], cementtile: ['moderne', 'classique'], paintedboards: ['blanc', 'bois'], mosaic: ['luxe', 'classique'], pebble: ['pierre', 'rustique'], boucle: ['textile', 'chaud'], versailles: ['bois', 'luxe', 'classique'], basketweave: ['bois', 'classique'] },
  wallModel: { classic: ['classique'], limewash: ['blanc', 'rustique'], stripes: ['classique'], toile: ['classique'], brickwall: ['rustique', 'pierre', 'chaud'], whitebrick: ['blanc', 'rustique'], logwall: ['rustique', 'bois', 'chaud'], shiplap: ['bois', 'blanc'], beadboard: ['bois', 'blanc', 'classique'], stonewall: ['pierre', 'rustique'], velvet: ['textile', 'luxe', 'chaud'], tadelakt: ['moderne', 'blanc'], concretewall: ['moderne', 'froid'], damask: ['classique', 'luxe'], woodpanel: ['bois', 'classique'], roughcast: ['rustique', 'blanc'], faience: ['blanc', 'classique'], burntwood: ['bois', 'rustique', 'chaud'], embossed: ['classique'], tartan: ['textile', 'chaud', 'classique'], snowflakes: ['froid', 'classique'], firwallpaper: ['classique', 'rustique'] },
  baseboardModel: { simple: ['blanc', 'moderne'], moulded: ['classique', 'blanc'], tall: ['classique', 'blanc'] },
  treeStandModel: { bowl: ['pierre', 'blanc'], log: ['rustique', 'bois'], bucket: ['metal', 'froid', 'rustique'], crossstand: ['bois', 'rustique'], crate: ['bois', 'rustique'], basket: ['rustique', 'bois', 'gaie'], pedestal: ['blanc', 'classique'] },
  rockModel: { granite: ['pierre', 'froid'], slate: ['pierre', 'froid'], moraine: ['pierre', 'rustique'] },
  ridgeModel: { alpine: ['froid', 'pierre'], foothills: ['rustique', 'froid'], needles: ['froid', 'pierre'] },
};

const normalize = text => String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Étiquettes d’un choix : exceptions explicites, plus les mots-clés du libellé et de l’identifiant.
export function tagsOf(family, id) {
  const tags = new Set(OVERRIDES[family]?.[id] ?? []);
  const label = BUILTIN_DECOR_MODELS[family]?.choices?.[id] ?? '';
  const text = normalize(`${label} ${id}`);
  for (const [tag, pattern] of KEYWORDS) if (pattern.test(text)) tags.add(tag);
  return tags;
}

const labelOf = (family, id) => BUILTIN_DECOR_MODELS[family]?.choices?.[id] ?? id;

// Ajoute un passage pour chaque choix courant : familles du décor, sapin d’intérieur, scène. Renvoie un nouvel objet.
export function recordUsage(usage, settings) {
  const next = { ...(usage ?? {}) };
  const bump = (family, choice) => {
    if (typeof choice !== 'string' || choice === 'none' || choice === 'auto') return;
    const counts = { ...(next[family] ?? {}) };
    counts[choice] = Math.min(USAGE_CAP, (counts[choice] ?? 0) + 1);
    next[family] = counts;
  };
  for (const family of Object.keys(BUILTIN_DECOR_MODELS)) bump(family, settings?.[family]);
  bump('treeModel', settings?.treeModel);
  bump('scene', settings?.scene);
  return next;
}

// Lecture et écriture tolérantes (stockage absent, illisible ou plein).
export function loadUsage(storage) {
  try {
    const value = JSON.parse(storage?.getItem(USAGE_KEY) ?? 'null');
    return value && typeof value === 'object' ? value : {};
  } catch { return {}; }
}
export function saveUsage(storage, usage) {
  try { storage?.setItem(USAGE_KEY, JSON.stringify(usage)); return true; } catch { return false; }
}
// Ensemble des ids « vus » (family:choice), ou null au premier lancement.
export function loadSeen(storage) {
  try {
    const value = JSON.parse(storage?.getItem(SEEN_KEY) ?? 'null');
    return Array.isArray(value) ? new Set(value) : null;
  } catch { return null; }
}
export function saveSeen(storage, ids) {
  try { storage?.setItem(SEEN_KEY, JSON.stringify([...new Set(ids)])); return true; } catch { return false; }
}

const jaccard = (a, b) => {
  let inter = 0;
  for (const tag of a) if (b.has(tag)) inter++;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
};

// Propose jusqu’à 5 choix nouveaux (absents de knownIds), classés par proximité avec les choix les plus utilisés.
export function recommend(usage, knownIds, newIds) {
  const known = new Set(knownIds ?? []);
  const used = [];
  let max = 0;
  for (const [family, counts] of Object.entries(usage ?? {})) {
    if (!BUILTIN_DECOR_MODELS[family]) continue;
    for (const [choice, count] of Object.entries(counts ?? {})) {
      if (count > 0 && BUILTIN_DECOR_MODELS[family].choices[choice]) {
        used.push({ family, choice, count, tags: tagsOf(family, choice) });
        max = Math.max(max, count);
      }
    }
  }
  if (!used.length) return [];
  const candidates = [];
  for (const id of newIds ?? []) {
    if (known.has(id)) continue;
    const [family, choice] = id.split(':');
    if (!BUILTIN_DECOR_MODELS[family]?.choices[choice] || choice === 'none') continue;
    const tags = tagsOf(family, choice);
    let score = 0, best = null, bestValue = 0;
    for (const u of used) {
      if (u.family === family && u.choice === choice) continue;
      const value = (u.count / max) * jaccard(tags, u.tags);
      score += value;
      if (value > bestValue) { bestValue = value; best = u; }
    }
    if (score > 0 && best) candidates.push({ family, choice, score, best });
  }
  candidates.sort((a, b) => b.score - a.score || `${a.family}:${a.choice}`.localeCompare(`${b.family}:${b.choice}`));
  const perFamily = {};
  const result = [];
  for (const c of candidates) {
    if (result.length >= RECOMMEND_LIMIT) break;
    if ((perFamily[c.family] ?? 0) >= PER_FAMILY_LIMIT) continue;
    perFamily[c.family] = (perFamily[c.family] ?? 0) + 1;
    result.push({
      famille: c.family,
      choix: c.choice,
      score: Math.round(c.score * 1000) / 1000,
      raison: t('Proche de « {label} », que vous utilisez souvent', { label: t(labelOf(c.best.family, c.best.choice)) }),
    });
  }
  return result;
}
