// Démo web et télé : l'application s'ouvre sans connexion une fois une scène téléchargée.
// Réseau d'abord (toujours la dernière version), copie locale en secours. Les boucles vidéo sont
// gérées par l'application (src/loop-cache.js) et ne passent pas par ici.
const SHELL = 'winterlight-shell-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(registration.scope)
    || request.headers.has('range') || url.pathname.includes('/baked/')) return;
  event.respondWith((async () => {
    const shell = await caches.open(SHELL);
    try {
      const response = await fetch(request);
      if (response.status === 200) event.waitUntil(shell.put(request, response.clone()).catch(() => {}));
      return response;
    } catch (error) {
      const copy = await shell.match(request, { ignoreSearch: request.mode === 'navigate', ignoreVary: true });
      if (copy) return copy;
      throw error;
    }
  })());
});
// Fichiers de l'application à garder ; ceux d'une ancienne version sont retirés.
self.addEventListener('message', event => {
  const files = event.data?.keep;
  if (!Array.isArray(files)) return;
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL), wanted = new Set(files.map(file => new URL(file, registration.scope).href));
    let failed = 0;
    for (const url of wanted) if (!await shell.match(url)) await shell.add(new Request(url, { cache: 'no-cache' })).catch(() => { failed++; });
    if (!failed && event.data.complete) for (const request of await shell.keys())
      if (/\/assets\/[^/]+\.(js|css)$/.test(new URL(request.url).pathname) && !wanted.has(request.url)) await shell.delete(request);
    event.ports[0]?.postMessage({ failed });
  })());
});
