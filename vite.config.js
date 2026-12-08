import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { defineConfig } from 'vite';

// Boucles photographiques précalculées au build (tools/bake.mjs) : dossier baked/.
// Elles ne passent pas par dist/ : l'application de bureau les embarque comme ressources
// (tauri.conf.json › bundle.resources) et les lit par le protocole « asset ». En
// développement et en prévisualisation, ce module les sert sous /baked/ avec les requêtes
// partielles (Range) qu'exige la lecture vidéo.
const BAKED = resolve(import.meta.dirname, process.env.WINTERLIGHT_BAKED_DIR || 'baked');
const TYPES = { '.json': 'application/json', '.mp4': 'video/mp4', '.webp': 'image/webp', '.png': 'image/png' };

export function servePath(root, url) {
  const path = decodeURIComponent(url.split('?')[0]).replace(/^\/baked\//, '');
  if (!/^[\w./-]+$/.test(path) || path.split('/').some(part => part === '..' || part.startsWith('.'))) return null;
  const file = normalize(join(root, path));
  return file.startsWith(root) ? file : null;
}

function bakedMiddleware(req, res, next) {
  if (!req.url?.startsWith('/baked/')) return next();
  const file = servePath(BAKED, req.url);
  if (!file || !existsSync(file) || !statSync(file).isFile()) {
    // Sans précalcul (CI, premier lancement) : index vide plutôt qu'une erreur 404 dans la console du navigateur.
    if (file && file === join(BAKED, 'index.json')) {
      res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-cache');
      res.end(JSON.stringify({ format: 2, entries: [] })); return;
    }
    res.statusCode = 404; res.end(); return;
  }
  const size = statSync(file).size;
  res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-cache');
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) { res.statusCode = 416; res.setHeader('Content-Range', `bytes */${size}`); res.end(); return; }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    res.setHeader('Content-Length', end - start + 1);
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.setHeader('Content-Length', size);
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(file).pipe(res);
}

export default defineConfig({
  plugins: [{
    name: 'winterlight-baked',
    configureServer(server) { server.middlewares.use(bakedMiddleware); },
    configurePreviewServer(server) { server.middlewares.use(bakedMiddleware); }
  }],
  build: {
    rollupOptions: { output: {
      // three.js à part : un fichier stable (mis en cache d'une version à l'autre) que le navigateur charge en
      // parallèle de l'interface, au lieu d'être noyé dans le chunk des scènes (qui changeait à chaque retouche).
      manualChunks(id) { if (id.includes('/node_modules/three/')) return 'three'; }
    } },
    // three.js minifié pèse ~750 ko et ne se découpe pas ; le reste des chunks reste sous 300 ko.
    chunkSizeWarningLimit: 800
  },
  // Tests de bout en bout : ni rechargement à chaud ni surveillance des fichiers, pour qu'une
  // modification pendant la suite ne recharge pas les pages en cours de test.
  ...(process.env.WINTERLIGHT_E2E ? { server: { hmr: false, watch: null } } : {})
});
