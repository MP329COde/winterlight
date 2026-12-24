// Boucles précalculées gardées dans le navigateur (démo web, télé) : téléchargées à l'avance, elles se
// lancent sans attente et sans connexion. L'application de bureau a ses propres fonds (src/packs.js).
// Rangement : Cache Storage, clé = adresse du fichier + version de la boucle. Une boucle recalculée
// change de version : l'ancienne copie n'est jamais mélangée à la nouvelle.
const STORE = 'winterlight-loops-v1';
const files = entry => [entry.video ?? 'loop.mp4', entry.poster ?? 'poster.webp', 'manifest.json'];

export const loopVersion = entry => `${entry.visualKey}-${entry.bytes ?? 0}`;
export const canKeepLoops = (env = globalThis) => !!env.caches && !env.__TAURI_INTERNALS__;
const base = () => new URL(`${import.meta.env?.BASE_URL ?? '/'}baked/`, globalThis.location?.href ?? 'http://localhost/').href;
const keyOf = (entry, file, root = base()) => `${root}${entry.dir}/${file}?v=${encodeURIComponent(loopVersion(entry))}`;

/** Lit un flux en annonçant l'avancée ; refuse un fichier plus court ou plus long que prévu. */
export async function readAll(response, expected, onBytes = () => {}) {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const type = response.headers.get('content-type') ?? 'application/octet-stream', parts = [];
  let received = 0;
  if (response.body?.getReader) {
    const reader = response.body.getReader();
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) { parts.push(chunk.value); received += chunk.value.length; onBytes(received); }
  } else { const all = new Uint8Array(await response.arrayBuffer()); parts.push(all); received = all.length; onBytes(received); }
  if (expected > 0 && received !== expected) throw new Error(`fichier incomplet : ${received} octets sur ${expected}`);
  return new Blob(parts, { type });
}

/** Télécharge une boucle entière. Le manifeste est rangé en dernier : sans lui, la boucle n'existe pas. */
export async function keepLoop(entry, { onProgress = () => {}, signal } = {}) {
  const store = await caches.open(STORE), root = base();
  await forgetLoop(entry); // copie d'une ancienne version
  try {
    for (const file of files(entry)) {
      const video = file === files(entry)[0];
      const response = await fetch(`${root}${entry.dir}/${file}`, { signal, cache: 'no-cache' });
      const blob = await readAll(response, video ? entry.bytes : 0, bytes => { if (video && entry.bytes) onProgress(Math.min(1, bytes / entry.bytes)); });
      if (file === 'manifest.json' && JSON.parse(await blob.text()).key !== entry.visualKey) throw new Error('version différente de l’index');
      await store.put(keyOf(entry, file, root), new Response(blob, { headers: { 'content-type': blob.type, 'content-length': String(blob.size) } }));
    }
  } catch (error) { await forgetLoop(entry); throw error; }
}

/** Retire une boucle, toutes versions confondues. */
export async function forgetLoop(entry) {
  const store = await caches.open(STORE), folder = `${base()}${entry.dir}/`;
  for (const request of await store.keys()) if (request.url.startsWith(folder)) await store.delete(request);
  for (const [key, url] of urls) if (key.startsWith(folder)) { urls.delete(key); url.then(value => value?.startsWith('blob:') && setTimeout(() => URL.revokeObjectURL(value), 60000)); }
}

/** Dossiers des boucles gardées, à jour par rapport à l'index. */
export async function keptLoops(entries) {
  if (!canKeepLoops()) return new Set();
  const store = await caches.open(STORE), known = new Set((await store.keys()).map(request => request.url));
  return new Set(entries.filter(entry => known.has(keyOf(entry, 'manifest.json'))).map(entry => entry.dir));
}

// Une seule adresse locale par fichier et par session.
const urls = new Map();
/** Adresse locale d'un fichier gardé, sinon null (il sera lu sur le réseau). */
export function keptUrl(entry, file) {
  if (!canKeepLoops()) return Promise.resolve(null);
  const key = keyOf(entry, file);
  if (!urls.has(key)) {
    const found = caches.open(STORE).then(async store => await store.match(keyOf(entry, 'manifest.json')) ? store.match(key) : null)
      .then(async response => response ? URL.createObjectURL(await response.blob()) : null).catch(() => null);
    urls.set(key, found);
    found.then(url => { if (!url && urls.get(key) === found) urls.delete(key); });
  }
  return urls.get(key);
}

/** Index lu sur le réseau, ou dernière copie connue hors connexion. */
export async function indexWithFallback(load) {
  const key = `${base()}index.json`;
  const index = await load().catch(() => null);
  if (!canKeepLoops()) return index;
  try {
    const store = await caches.open(STORE);
    if (index) { await store.put(key, new Response(JSON.stringify(index), { headers: { 'content-type': 'application/json' } })); return index; }
    return await (await store.match(key))?.json() ?? null;
  } catch { return index; }
}
