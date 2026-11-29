import { aspectMatches, validManifest } from './photo-bake.js';

// Sources d'images précalculées :
//  1. le cache local (IndexedDB) des précalculs faits dans l'application ;
//  2. les précalculs livrés avec l'application par la CI (public/baked).
const DB_NAME = 'winterlight-photo';
const MAX_CACHED = 4;

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let database = null;
function open() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  database ||= new Promise(resolve => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('manifests', { keyPath: 'id' });
      req.result.createObjectStore('frames');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  return database;
}

const cacheId = (key, width, height) => `${key}@${width}x${height}`;

export async function findCached(key, width, height) {
  const db = await open();
  if (!db) return null;
  try {
    const entries = await request(db.transaction('manifests').objectStore('manifests').getAll());
    const exact = entries.find(entry => entry.id === cacheId(key, width, height));
    const entry = exact || entries.find(item => item.manifest.key === key && aspectMatches(item.manifest, width, height));
    if (!entry || !validManifest(entry.manifest)) return null;
    const tx = db.transaction('manifests', 'readwrite');
    tx.objectStore('manifests').put({ ...entry, used: Date.now() });
    return {
      manifest: entry.manifest, source: 'cache',
      frame: async index => {
        const blob = await request(db.transaction('frames').objectStore('frames').get(`${entry.id}#${index}`));
        if (!blob) throw new Error('Image précalculée manquante.');
        return blob;
      }
    };
  } catch { return null; }
}

export async function storeBake(manifest, blobs) {
  const db = await open();
  if (!db) return false;
  const id = cacheId(manifest.key, manifest.width, manifest.height);
  try {
    const tx = db.transaction(['manifests', 'frames'], 'readwrite');
    blobs.forEach((blob, i) => tx.objectStore('frames').put(blob, `${id}#${i}`));
    tx.objectStore('manifests').put({ id, manifest, used: Date.now() });
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
    await evict(db);
    return true;
  } catch { return false; }
}

// Ne garde que les précalculs les plus récemment utilisés : chacun pèse plusieurs dizaines de Mio.
async function evict(db) {
  const entries = await request(db.transaction('manifests').objectStore('manifests').getAll());
  const stale = entries.sort((a, b) => b.used - a.used).slice(MAX_CACHED);
  if (!stale.length) return;
  const tx = db.transaction(['manifests', 'frames'], 'readwrite');
  for (const entry of stale) {
    tx.objectStore('manifests').delete(entry.id);
    tx.objectStore('frames').delete(IDBKeyRange.bound(`${entry.id}#`, `${entry.id}#\uffff`));
  }
}

export async function clearCache() {
  const db = await open();
  if (!db) return;
  const tx = db.transaction(['manifests', 'frames'], 'readwrite');
  tx.objectStore('manifests').clear(); tx.objectStore('frames').clear();
  await new Promise(resolve => { tx.oncomplete = resolve; tx.onerror = resolve; });
}

let shipped = null;
const base = () => (import.meta.env?.BASE_URL ?? '/');

// L'index est facultatif : sans précalcul livré (développement), on précalcule localement.
async function shippedIndex() {
  shipped ||= fetch(`${base()}baked/index.json`, { cache: 'no-cache' })
    .then(response => response.ok && (response.headers.get('content-type') || '').includes('json') ? response.json() : null)
    .then(index => index?.format === 1 && index.entries && typeof index.entries === 'object' ? index.entries : {})
    .catch(() => ({}));
  return shipped;
}

export async function findShipped(key, width, height) {
  const entries = await shippedIndex();
  const candidates = (entries[key] || []).filter(item => aspectMatches(item, width, height))
    .sort((a, b) => Math.abs(a.width * a.height - width * height) - Math.abs(b.width * b.height - width * height));
  for (const item of candidates) {
    if (!/^[\w.-]+$/.test(item.dir)) continue;
    const root = `${base()}baked/${item.dir}/`;
    const manifest = await fetch(`${root}manifest.json`).then(r => r.ok ? r.json() : null).catch(() => null);
    if (!validManifest(manifest) || manifest.key !== key) continue;
    return {
      manifest, source: 'ci',
      frame: async index => {
        const response = await fetch(root + manifest.files[index]);
        if (!response.ok) throw new Error('Image précalculée manquante.');
        return response.blob();
      }
    };
  }
  return null;
}
