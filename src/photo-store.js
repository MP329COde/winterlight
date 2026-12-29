import { indexWithFallback, keptUrl } from './loop-cache.js';
import { INDEX_FORMAT, pickVariant, validManifest } from './photo-bake.js';

// Boucles photographiques livrées avec l'application. Elles sont toutes précalculées
// au build (tools/bake.mjs, CI) : l'application ne précalcule jamais sur la machine.
//  - web / développement : servies sous <base>/baked/ (dossier baked/ du dépôt) ;
//  - application de bureau : ressources de l'installateur, lues par le protocole
//    « asset » de Tauri (requêtes partielles, nécessaires à la lecture vidéo).

// Résout l'URL d'un fichier de baked/ (chemin relatif sûr, séparé par « / »).
let resolverPromise = null;
function bakedUrl(path) {
  resolverPromise ||= (async () => {
    if (typeof window !== 'undefined' && window.__TAURI_INTERNALS__) {
      try {
        const { invoke, convertFileSrc } = await import('@tauri-apps/api/core');
        const dir = await invoke('baked_dir');
        if (dir) return rel => convertFileSrc(`${dir.replace(/[\\/]+$/, '')}/${rel}`);
      } catch { /* repli sur les fichiers du frontal */ }
    }
    const base = `${import.meta.env?.BASE_URL ?? '/'}baked/`;
    return rel => base + rel;
  })();
  return resolverPromise.then(resolve => resolve(path));
}

const SAFE = /^[\w.-]+$/;

// Empreinte du code de rendu de cette application (render-hash.json, écrit par vite.config.js).
export function renderHash() {
  return fetch(`${import.meta.env?.BASE_URL ?? '/'}render-hash.json`, { cache: 'no-cache' })
    .then(response => response.ok ? response.json() : null)
    .then(data => typeof data?.codeHash === 'string' ? data.codeHash : null)
    .catch(() => null);
}

let shipped = null;
// Boucles reconnues défectueuses pendant cette session (manifeste incohérent, vidéo absente ou
// tronquée) : elles ne sont plus proposées, une autre boucle ou le temps réel prend le relais.
const broken = new Set();

const validEntry = entry => !!entry && typeof entry.dir === 'string' && SAFE.test(entry.dir) &&
  typeof entry.visualKey === 'string' && typeof entry.scene === 'string';

// Index des boucles livrées ; vide (et non une erreur) si l'application a été construite sans précalcul.
export async function shippedEntries() {
  shipped ||= indexWithFallback(() => bakedUrl('index.json').then(url => fetch(url, { cache: 'no-cache' }))
    .then(response => response.ok ? response.json() : null))
    .then(index => index?.format === INDEX_FORMAT && Array.isArray(index.entries) ? index.entries.filter(validEntry) : [])
    .catch(() => []);
  return shipped;
}

// Le manifeste doit correspondre à l'entrée de l'index (sinon index.json et dossier ont divergé,
// par exemple un précalcul interrompu ou deux précalculs concurrents).
export function manifestMatches(manifest, entry) {
  if (!validManifest(manifest) || manifest.key !== entry.visualKey) return false;
  if (!(manifest.fps > 0 && manifest.frames >= 2)) return false;
  if (typeof manifest.duration === 'number' && Math.abs(manifest.duration - manifest.frames / manifest.fps) > .05) return false;
  for (const field of ['width', 'height', 'frames']) if (entry[field] !== undefined && entry[field] !== manifest[field]) return false;
  return true;
}

// Sonde légère de la vidéo : présente, commence comme un MP4 (boîte « ftyp ») et, si le serveur
// indique sa taille, de la taille annoncée par le manifeste (fichier tronqué). Seuls les premiers
// octets sont lus, même si le serveur ignore la requête partielle.
export async function probeVideo(url, expectedBytes) {
  try {
    const response = await fetch(url, { headers: { Range: 'bytes=0-63' }, cache: 'no-cache' });
    if (!response.ok) return false;
    let total = null;
    const range = /\/(\d+)\s*$/.exec(response.headers?.get?.('content-range') ?? '');
    if (response.status === 206 && range) total = Number(range[1]);
    else if (response.status === 200 && response.headers?.get?.('content-length')) total = Number(response.headers.get('content-length'));
    let head;
    if (response.body?.getReader) {
      const reader = response.body.getReader();
      const { value } = await reader.read();
      reader.cancel().catch(() => {});
      head = value;
    } else head = new Uint8Array(await response.arrayBuffer()).subarray(0, 64);
    if (!head || head.length < 8 || String.fromCharCode(...head.subarray(4, 8)) !== 'ftyp') return false;
    if (Number.isInteger(expectedBytes) && expectedBytes > 0 && Number.isFinite(total) && total > 0 && total !== expectedBytes) return false;
    return true;
  } catch { return false; }
}

// Boucle à diffuser pour ces réglages : exacte si livrée, sinon la plus proche de la même scène.
// Une boucle défectueuse est écartée au profit de la suivante ; sans boucle valide, null : la scène
// reste rendue en temps réel.
// Boucles des créations installées depuis la bibliothèque (src/library-runtime.js) : même forme
// que les entrées de l'index, avec base, l'URL de leur dossier baked/.
const libraryLoops = [];
export function registerLibraryLoop(entry) {
  if (!validEntry(entry) || typeof entry.base !== 'string') return;
  const index = libraryLoops.findIndex(item => item.dir === entry.dir);
  if (index >= 0) libraryLoops.splice(index, 1);
  libraryLoops.push(entry);
}
// Une boucle téléchargée à l'avance (src/loop-cache.js) passe avant le réseau.
const urlFor = async (entry, path) => entry.base ? `${entry.base}${path}`
  : await keptUrl(entry, path.slice(entry.dir.length + 1)) ?? bakedUrl(path);

// Les profils légers (télé, économie, minimal) coupent le halo pour ménager le rendu 3D. Dans une boucle,
// il est déjà calculé : ce choix de performance n'écarte pas la vidéo, bien plus légère à afficher.
const LIGHT_PROFILES = new Set(['tv', 'economy', 'minimal']);
export const loopSettings = settings => LIGHT_PROFILES.has(settings.profile) && settings.bloom === false ? { ...settings, bloom: true, dof: true } : settings;

export async function findShipped(wanted) {
  const settings = loopSettings(wanted);
  const entries = [...await shippedEntries(), ...libraryLoops];
  for (let attempt = 0; attempt < 4; attempt++) {
    const choice = pickVariant(entries.filter(entry => !broken.has(entry.dir)), settings);
    if (!choice) return null;
    const { entry } = choice, dir = entry.dir;
    const manifest = await urlFor(entry, `${dir}/manifest.json`).then(url => fetch(url, { cache: 'no-cache' }))
      .then(r => r.ok ? r.json() : null).catch(() => null);
    const video = manifestMatches(manifest, entry) ? await urlFor(entry, `${dir}/${manifest.video}`) : null;
    if (!video || !(await probeVideo(video, manifest.bytes))) {
      broken.add(dir);
      console.warn(`Boucle précalculée « ${entry.id ?? dir} » invalide : ${video ? 'vidéo absente ou tronquée' : 'manifeste incohérent'} ; repli.`);
      continue;
    }
    return {
      manifest, source: 'ci', exact: choice.exact, variant: entry.id, dir,
      video, poster: manifest.poster ? await urlFor(entry, `${dir}/${manifest.poster}`) : null
    };
  }
  return null;
}

// La lecture de cette boucle a échoué (vidéo corrompue, codec refusé, délai dépassé) : elle n'est
// plus proposée pendant la session ; le moteur rend la scène en temps réel ou prend une autre boucle.
export function markBroken(source) {
  const dir = typeof source === 'string' ? source : source?.dir;
  if (typeof dir === 'string' && SAFE.test(dir)) broken.add(dir);
}

// Affiche de chaque scène (vignette des cartes de l'application) : { scène: URL }. Pour les
// « Décors d'hiver », la première composition.
export async function posterUrls() {
  const entries = [...await shippedEntries(), ...libraryLoops];
  const result = {};
  for (const entry of entries) {
    if (result[entry.scene] || (entry.scene === 'photo' && (entry.settings?.photoIndex ?? 0) !== 0)) continue;
    result[entry.scene] = await urlFor(entry, `${entry.dir}/poster.webp`);
  }
  return result;
}

// Pour les tests : oublie l'index chargé.
export function resetShipped() { shipped = null; resolverPromise = null; broken.clear(); }
