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

// Aucun octet pendant ce délai : la connexion est considérée comme perdue (télé en veille, Wi-Fi faible).
const STALL_MS = 30000, ATTEMPTS = 3;

/**
 * Range un fichier dans le cache en l'écrivant au fil de l'eau : une boucle de plusieurs dizaines de Mo
 * n'est jamais tenue en mémoire (le navigateur d'une télé plantait). Refuse un fichier incomplet.
 */
export async function storeStream(store, key, response, expected, onBytes = () => {}, touch = () => {}) {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const type = response.headers.get('content-type') ?? 'application/octet-stream';
  if (!response.body?.pipeThrough || typeof TransformStream !== 'function') {
    const blob = await readAll(response, expected, bytes => { touch(); onBytes(bytes); });
    return store.put(key, new Response(blob, { headers: { 'content-type': blob.type, 'content-length': String(blob.size) } }));
  }
  let received = 0;
  const count = new TransformStream({
    transform(chunk, controller) { received += chunk.length; touch(); onBytes(received); controller.enqueue(chunk); },
    // Une erreur ici fait échouer put() : la copie partielle n'est jamais enregistrée.
    flush() { if (expected > 0 && received !== expected) throw new Error(`fichier incomplet : ${received} octets sur ${expected}`); }
  });
  const headers = { 'content-type': type, ...(expected > 0 ? { 'content-length': String(expected) } : {}) };
  await store.put(key, new Response(response.body.pipeThrough(count), { headers }));
}

// Une tentative, interrompue si la connexion ne donne plus rien.
async function attempt(url, signal, run) {
  const stall = new AbortController();
  const cancel = () => stall.abort(signal.reason);
  signal?.addEventListener('abort', cancel, { once: true });
  let timer;
  const touch = () => { clearTimeout(timer); timer = setTimeout(() => stall.abort(new Error('connexion interrompue')), STALL_MS); };
  try {
    touch();
    return await run(await fetch(url, { signal: stall.signal, cache: 'no-cache' }), touch);
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
}

/** Télécharge une boucle entière. Le manifeste est rangé en dernier : sans lui, la boucle n'existe pas. */
export async function keepLoop(entry, { onProgress = () => {}, signal, pause = ms => new Promise(done => setTimeout(done, ms)) } = {}) {
  const store = await caches.open(STORE), root = base();
  await forgetLoop(entry); // copie d'une ancienne version
  // Place vérifiée avant de commencer : mieux qu'un échec à 95 %.
  const space = await globalThis.navigator?.storage?.estimate?.().catch(() => null);
  if (entry.bytes && space?.quota && space.quota - (space.usage ?? 0) < entry.bytes * 1.05) throw new DOMException('place insuffisante', 'QuotaExceededError');
  try {
    for (const file of files(entry)) {
      const video = file === files(entry)[0], url = `${root}${entry.dir}/${file}`, key = keyOf(entry, file, root);
      for (let tries = 1; ; tries++) {
        try {
          await attempt(url, signal, async (response, touch) => {
            if (file !== 'manifest.json') return storeStream(store, key, response, video ? entry.bytes : 0,
              bytes => { if (video && entry.bytes) onProgress(Math.min(1, bytes / entry.bytes)); }, touch);
            const blob = await readAll(response, 0);
            if (JSON.parse(await blob.text()).key !== entry.visualKey) throw new Error('version différente de l’index');
            return store.put(key, new Response(blob, { headers: { 'content-type': blob.type, 'content-length': String(blob.size) } }));
          });
          break;
        } catch (error) {
          // Annulation, disque plein, fichier absent ou autre version : réessayer n'y changerait rien.
          if (signal?.aborted || error.name === 'QuotaExceededError' || /HTTP 4|version différente/.test(error.message) || tries >= ATTEMPTS) throw error;
          await pause(1000 * tries);
        }
      }
    }
  } catch (error) {
    await forgetLoop(entry);
    if (signal?.aborted) throw new DOMException('arrêté', 'AbortError');
    throw error;
  }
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
