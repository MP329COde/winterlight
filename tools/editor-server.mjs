// API de l'éditeur visuel, servie uniquement par le serveur de développement (npm run editor).
//   GET    /__editor/scenes            liste des scènes de content/scenes
//   GET    /__editor/scenes/:id        une scène (404 si absente, null avec ?optional=1)
//   PUT    /__editor/scenes/:id        enregistre (validée), met à jour le catalogue de précalcul
//   POST   /__editor/scenes/:id        crée (409 si elle existe)
//   DELETE /__editor/scenes/:id        supprime une scène et sa variante de précalcul
//   GET    /__editor/models            modèles glTF disponibles
//   POST   /__editor/models?name=x.glb importe un modèle (corps binaire)
//   GET    /__editor/trees             modèles de sapins (intégrés et personnalisés : drapeaux builtin/custom)
//   PUT    /__editor/trees/:id         enregistre content/trees/<id>.json (validé ; remplace un intégré de même id)
//   POST   /__editor/trees/:id         crée (409 si le fichier existe)
//   DELETE /__editor/trees/:id         supprime un modèle personnalisé (un intégré remplacé revient à l'origine)
//   GET    /__editor/components        familles du décor : schéma des paramètres, presets intégrés et personnalisés
//   PUT    /__editor/components/:famille/:id  enregistre content/components/<famille>/<id>.json (validé ; remplace un intégré de même id)
//   POST   /__editor/components/:famille/:id  crée (409 si le fichier existe)
//   DELETE /__editor/components/:famille/:id  supprime un modèle personnalisé
//   GET    /__editor/catalog           catalogue de précalcul
//   POST   /__editor/bake/:id          précalcule la scène (progression en texte, au fil de l'eau)
//   GET    /content/models/<fichier>   sert les modèles du dossier de contenu
import { spawn } from 'node:child_process';
import os from 'node:os';
import { createBakeQueue, createBakeQueueMiddleware } from './bake-queue.mjs';
import { createLibraryMiddleware } from './library.mjs';
import { createReadStream, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  MAX_MODEL_BYTES, contentDir, deleteComponent, deleteScene, listComponents, saveComponent, deleteTree, listModels, listScenes, listTrees, modelPath, readCatalog, readScene, saveModel, saveScene,
  saveTree
} from './scene-files.mjs';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_JSON_BYTES = 2 * 1024 * 1024;

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) { reject(Object.assign(new Error('Requête trop volumineuse.'), { status: 413 })); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

// Le serveur de développement écoute sur 127.0.0.1, mais une page tierce pourrait tout de même
// envoyer des requêtes : les écritures exigent une origine locale et un en-tête propre à l'éditeur.
function trusted(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  if (req.headers['x-winterlight-editor'] !== '1') return false;
  const origin = req.headers.origin;
  return !origin || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin);
}

export function createEditorMiddleware({ dir = contentDir(projectRoot), bakeCommand } = {}) {
  let baking = null;
  return async function editorMiddleware(req, res, next) {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/content/models/') && (req.method === 'GET' || req.method === 'HEAD')) {
        const path = modelPath(dir, decodeURIComponent(url.pathname.slice('/content/models/'.length)));
        if (!existsSync(path)) { send(res, 404, { error: 'Modèle introuvable.' }); return; }
        res.setHeader('Content-Type', path.endsWith('.glb') ? 'model/gltf-binary' : 'model/gltf+json');
        res.setHeader('Cache-Control', 'no-store');
        createReadStream(path).pipe(res);
        return;
      }
      if (!url.pathname.startsWith('/__editor/')) { next(); return; }
      if (!trusted(req)) { send(res, 403, { error: 'Requête refusée.' }); return; }
      const [, , resource, id] = url.pathname.split('/');
      if (resource === 'scenes' && !id && req.method === 'GET') { send(res, 200, await listScenes(dir)); return; }
      if (resource === 'scenes' && id) {
        if (req.method === 'GET') {
          const data = await readScene(dir, id);
          // ?optional=1 : une scène sans fichier de surcharge n'est pas une erreur (pas de 404 dans la console).
          if (data || url.searchParams.has('optional')) send(res, 200, data); else send(res, 404, { error: 'Scène introuvable.' });
          return;
        }
        if (req.method === 'PUT' || req.method === 'POST') {
          const raw = JSON.parse((await readBody(req, MAX_JSON_BYTES)).toString('utf8'));
          send(res, req.method === 'POST' ? 201 : 200, await saveScene(dir, raw, { id, create: req.method === 'POST' }));
          return;
        }
        if (req.method === 'DELETE') { send(res, (await deleteScene(dir, id)) ? 200 : 404, { id }); return; }
      }
      if (resource === 'models' && req.method === 'GET') { send(res, 200, await listModels(dir)); return; }
      if (resource === 'models' && req.method === 'POST') {
        send(res, 201, await saveModel(dir, url.searchParams.get('name'), await readBody(req, MAX_MODEL_BYTES + 1)));
        return;
      }
      if (resource === 'trees' && !id && req.method === 'GET') { send(res, 200, await listTrees(dir)); return; }
      if (resource === 'trees' && id) {
        if (req.method === 'PUT' || req.method === 'POST') {
          const raw = JSON.parse((await readBody(req, MAX_JSON_BYTES)).toString('utf8'));
          send(res, req.method === 'POST' ? 201 : 200, await saveTree(dir, raw, { id, create: req.method === 'POST' }));
          return;
        }
        if (req.method === 'DELETE') { send(res, (await deleteTree(dir, id)) ? 200 : 404, { id }); return; }
      }
      if (resource === 'components') {
        const [, , , family, item] = url.pathname.split('/');
        if (!family && req.method === 'GET') { send(res, 200, await listComponents(dir)); return; }
        if (family && item) {
          if (req.method === 'PUT' || req.method === 'POST') {
            const raw = JSON.parse((await readBody(req, MAX_JSON_BYTES)).toString('utf8'));
            send(res, req.method === 'POST' ? 201 : 200, await saveComponent(dir, family, raw, { id: item, create: req.method === 'POST' }));
            return;
          }
          if (req.method === 'DELETE') { send(res, (await deleteComponent(dir, family, item)) ? 200 : 404, { family, id: item }); return; }
        }
      }
      if (resource === 'catalog' && req.method === 'GET') { send(res, 200, await readCatalog(dir)); return; }
      if (resource === 'bake' && id && req.method === 'POST') {
        if (baking) { send(res, 409, { error: 'Un précalcul est déjà en cours.' }); return; }
        const variant = (await readCatalog(dir)).variants.find(item => item.id === id || item.scene === id);
        if (!variant) { send(res, 404, { error: `Aucune variante « ${id} » dans content/bake-catalog.json.` }); return; }
        const [command, ...args] = bakeCommand?.(variant.id) ?? [process.execPath, join(projectRoot, 'tools/bake.mjs'), '--variants', variant.id, '--gpu'];
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        baking = spawn(command, args, { cwd: projectRoot, env: { ...process.env, FORCE_COLOR: '0' } });
        // Priorité basse : le précalcul ne doit pas rendre la machine (ni l'éditeur) poussive.
        try { os.setPriority(baking.pid, 15); } catch { /* plateforme sans priorités : ignoré */ }
        const forward = chunk => res.write(chunk);
        baking.stdout.on('data', forward); baking.stderr.on('data', forward);
        baking.on('error', error => { res.write(`\nÉchec du lancement : ${error.message}\n`); });
        baking.on('close', code => { baking = null; res.end(`\n[terminé : code ${code}]\n`); });
        req.on('close', () => { if (!res.writableEnded) baking?.kill(); });
        return;
      }
      send(res, 404, { error: 'Ressource inconnue.' });
    } catch (error) {
      send(res, error.status || (error instanceof SyntaxError || error.name === 'SceneDataError' ? 400 : 500),
        { error: error.message, details: error.errors });
    }
  };
}

// Greffon Vite : n'existe que dans le serveur de l'éditeur, jamais dans le build de l'application.
export function editorPlugin(options = {}) {
  const dir = options.dir ?? contentDir(projectRoot);
  return {
    name: 'winterlight-editor',
    apply: 'serve',
    configureServer(server) {
      // File de précalcul planifiée (plage horaire, batterie, priorité basse) : avant le
      // middleware principal, qui répond 404 à toute route /__editor/ qu'il ne connaît pas.
      const bakeQueue = createBakeQueue({ root: projectRoot }).start();
      server.middlewares.use(createBakeQueueMiddleware(bakeQueue));
      server.httpServer?.once('close', () => bakeQueue.stop());
      server.middlewares.use(createLibraryMiddleware({ contentDir: dir }));
      server.middlewares.use(createEditorMiddleware({ ...options, dir }));
    },
    // Les enregistrements de l'éditeur ne doivent pas recharger la page en cours d'édition.
    handleHotUpdate({ file }) { if (file.startsWith(dir)) return []; }
  };
}
