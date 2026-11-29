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

let shipped = null;
// Index des boucles livrées ; vide (et non une erreur) si l'application a été construite sans précalcul.
export async function shippedEntries() {
  shipped ||= bakedUrl('index.json').then(url => fetch(url, { cache: 'no-cache' }))
    .then(response => response.ok ? response.json() : null)
    .then(index => index?.format === INDEX_FORMAT && Array.isArray(index.entries)
      ? index.entries.filter(entry => entry && SAFE.test(entry.dir) && typeof entry.visualKey === 'string') : [])
    .catch(() => []);
  return shipped;
}

// Boucle à diffuser pour ces réglages : exacte si livrée, sinon la plus proche de la même scène.
export async function findShipped(settings) {
  const entries = await shippedEntries();
  const choice = pickVariant(entries, settings);
  if (!choice) return null;
  const dir = choice.entry.dir;
  const manifest = await bakedUrl(`${dir}/manifest.json`).then(url => fetch(url)).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!validManifest(manifest) || manifest.key !== choice.entry.visualKey) return null;
  return {
    manifest, source: 'ci', exact: choice.exact, variant: choice.entry.id,
    video: await bakedUrl(`${dir}/${manifest.video}`), poster: manifest.poster ? await bakedUrl(`${dir}/${manifest.poster}`) : null
  };
}

// Pour les tests : oublie l'index chargé.
export function resetShipped() { shipped = null; resolverPromise = null; }
