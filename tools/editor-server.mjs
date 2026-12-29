// API de l'éditeur visuel, servie uniquement par le serveur de développement (npm run editor).
//   GET    /__editor/scenes            liste des scènes de content/scenes
//   GET    /__editor/scenes/:id        une scène (404 si absente, null avec ?optional=1)
//   PUT    /__editor/scenes/:id        enregistre (validée), met à jour le catalogue de précalcul
//   POST   /__editor/scenes/:id        crée (409 si elle existe)
//   DELETE /__editor/scenes/:id        supprime une scène et sa variante de précalcul
//   GET    /__editor/versions[/:id]    dernières versions de chaque scène, ou historique d'une scène
//   POST   /__editor/versions/:id      ajoute une version (.winterlight/versions, hors git)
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
//   (atelier 3D, bibliothèques de modèles, Blender : voir tools/studio-routes.mjs)
//   (« Importer une photo » : voir tools/import-routes.mjs)
//   GET    /__editor/catalog           catalogue de précalcul
//   POST   /__editor/bake/:id          précalcule la scène (progression en texte, au fil de l'eau)
//   GET    /__editor/bake-status       état des boucles du catalogue : fresh (à jour) | stale (périmée) | absent
//   GET    /content/models/<fichier>   sert les modèles du dossier de contenu
import { execFile, spawn } from 'node:child_process';
import os from 'node:os';
import { createBakeQueue, createBakeQueueMiddleware } from './bake-queue.mjs';
import { createLibraryMiddleware } from './library.mjs';
import { createAiMiddleware } from './ai/routes.mjs';
import { handleStudio } from './studio-routes.mjs';
import { handleHouse } from './house-routes.mjs';
import { handleBlender } from './blender-routes.mjs';
import { createImportRoutes } from './import-routes.mjs';
import { addVersion, latestVersions, listVersions } from './version-files.mjs';
import { createReadStream, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  MAX_MODEL_BYTES, contentDir, deleteComponent, deleteScene, listComponents, saveComponent, deleteTree, listModels, listScenes, listTrees, modelPath, readCatalog, readScene, saveModel, saveScene,
  saveTree
} from './scene-files.mjs';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_JSON_BYTES = 2 * 1024 * 1024;
// Une version porte le texte de la scène et sa vignette.
const MAX_VERSION_BYTES = 4 * 1024 * 1024;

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

// Arrête un précalcul : SIGTERM (nettoyage par bake.mjs), puis SIGKILL s'il ne s'arrête pas.
function stopBake(job, graceMs = 15_000) {
  if (!job || job.child.exitCode !== null || job.child.signalCode !== null) return;
  job.cancelled = true;
  job.child.kill('SIGTERM');
  job.killTimer = setTimeout(() => job.child.kill('SIGKILL'), graceMs);
  job.killTimer.unref?.();
}

// État des boucles : bake.mjs --stale liste les variantes absentes ou périmées (empreintes du code
// et du contenu) ; une variante listée dont le manifeste existe est « périmée », sinon « absente ».
function runStale(command, args) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { cwd: projectRoot, timeout: 120_000, maxBuffer: 1 << 20, env: { ...process.env, FORCE_COLOR: '0' } }, (error, stdout, stderr) => {
      if (error) reject(new Error(`État des boucles indisponible : ${(stderr || error.message).trim().split('\n').pop()}`));
      else resolve(stdout.split(/\r?\n/).map(line => line.trim()).filter(Boolean));
    });
  });
}

export function createEditorMiddleware({ dir = contentDir(projectRoot), bakeCommand, bakeOut = join(projectRoot, 'baked'), importDir, importCommand,
  staleCommand = () => [process.execPath, join(projectRoot, 'tools/bake.mjs'), '--stale', '--content', dir, '--out', bakeOut] } = {}) {
  let baking = null;
  const imports = createImportRoutes({ workDir: importDir, command: importCommand });
  // Fermeture du serveur de l'éditeur : aucun précalcul (ni Chromium) ne doit lui survivre.
  const onExit = () => { if (baking) baking.child.kill('SIGTERM'); };
  process.once('exit', onExit);
  editorMiddleware.stop = () => { stopBake(baking); imports.stop(); process.off('exit', onExit); };
  editorMiddleware.bakingVariant = () => baking?.variant ?? null;
  return editorMiddleware;
  async function editorMiddleware(req, res, next) {
    const url = new URL(req.url, 'http://localhost');
    try {
      // « ?import&url » est le module JavaScript que Vite fabrique pour import.meta.glob : à lui laisser,
      // sinon le navigateur reçoit le binaire à la place du module et l'éditeur ne démarre plus.
      if (url.pathname.startsWith('/content/models/') && !url.searchParams.has('import') && (req.method === 'GET' || req.method === 'HEAD')) {
        const path = modelPath(dir, decodeURIComponent(url.pathname.slice('/content/models/'.length)));
        if (!existsSync(path)) { send(res, 404, { error: 'Modèle introuvable.' }); return; }
        res.setHeader('Content-Type', path.endsWith('.glb') ? 'model/gltf-binary' : 'model/gltf+json');
        res.setHeader('Cache-Control', 'no-store');
        createReadStream(path).pipe(res);
        return;
      }
      if (!url.pathname.startsWith('/__editor/')) { next(); return; }
      if (!trusted(req)) { send(res, 403, { error: 'Requête refusée.' }); return; }
      if (await handleStudio(req, res, url, { dir, readBody, send })) return;
      if (await handleHouse(req, res, url, { dir, readBody, send })) return;
      if (await handleBlender(req, res, url, { dir, readBody, send })) return;
      if (await imports.handle(req, res, url, { readBody, send })) return;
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
      if (resource === 'versions') {
        if (!id && req.method === 'GET') { send(res, 200, await latestVersions(dir)); return; }
        if (id && req.method === 'GET') { send(res, 200, await listVersions(dir, id)); return; }
        if (id && req.method === 'POST') {
          const entry = JSON.parse((await readBody(req, MAX_VERSION_BYTES)).toString('utf8'));
          send(res, 200, { added: await addVersion(dir, id, entry) });
          return;
        }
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
      if (resource === 'bake-status' && !id && req.method === 'GET') {
        const catalog = await readCatalog(dir);
        const [command, ...args] = staleCommand();
        const stale = new Set(await runStale(command, args));
        send(res, 200, {
          baking: baking?.variant ?? null,
          variants: catalog.variants.map(variant => ({
            id: variant.id, scene: variant.scene, label: variant.label ?? variant.id,
            state: !stale.has(variant.id) ? 'fresh' : existsSync(join(bakeOut, variant.id, 'manifest.json')) ? 'stale' : 'absent'
          }))
        });
        return;
      }
      if (resource === 'bake' && id && req.method === 'POST') {
        if (baking) { send(res, 409, { error: `Un précalcul est déjà en cours (« ${baking.variant} »). Attendez sa fin avant d’en lancer un autre.` }); return; }
        const variant = (await readCatalog(dir)).variants.find(item => item.id === id || item.scene === id);
        if (!variant) { send(res, 404, { error: `Aucune variante « ${id} » dans content/bake-catalog.json.` }); return; }
        const [command, ...args] = bakeCommand?.(variant.id) ?? [process.execPath, join(projectRoot, 'tools/bake.mjs'), '--variants', variant.id, '--gpu'];
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        // Sans mise en tampon par un mandataire : la progression doit arriver au fil de l'eau.
        res.setHeader('X-Accel-Buffering', 'no');
        res.write(`Précalcul de « ${variant.id} » lancé…\n`);
        const child = spawn(command, args, { cwd: projectRoot, env: { ...process.env, FORCE_COLOR: '0' } });
        const job = baking = { child, variant: variant.id, cancelled: false };
        // Priorité basse : le précalcul ne doit pas rendre la machine (ni l'éditeur) poussive.
        try { os.setPriority(child.pid, 15); } catch { /* plateforme sans priorités : ignoré */ }
        const write = chunk => { if (!res.writableEnded && !res.destroyed) res.write(chunk); };
        child.stdout.on('data', write); child.stderr.on('data', write);
        child.on('error', error => { write(`\nÉchec du lancement du précalcul : ${error.message}\n`); });
        child.on('close', (code, signal) => {
          clearTimeout(job.killTimer);
          if (baking === job) baking = null;
          const status = code ?? 1;
          const reason = job.cancelled ? ' (annulé)' : signal ? ` (interrompu par ${signal})` : '';
          if (!res.writableEnded) res.end(`\n[terminé : code ${status}]${reason}\n`);
        });
        // Client parti (page rechargée ou fermée, requête annulée) : le précalcul est arrêté
        // proprement (bake.mjs ferme Chromium et ffmpeg, supprime ses images), puis de force.
        // NB : c'est la réponse qui signale la déconnexion ; « close » sur la requête survient dès
        // que son corps (vide) est lu, ce qui tuait le précalcul ou ne le tuait jamais.
        res.on('close', () => { if (baking === job) stopBake(job); });
        return;
      }
      send(res, 404, { error: 'Ressource inconnue.' });
    } catch (error) {
      send(res, error.status || (error instanceof SyntaxError || error.name === 'SceneDataError' ? 400 : 500),
        { error: error.message, details: error.errors });
    }
  }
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
      // Assistant IA (discussion, modèles, outils MCP).
      server.middlewares.use(createAiMiddleware({ dir }));
      const editor = createEditorMiddleware({ ...options, dir });
      server.httpServer?.once('close', () => editor.stop());
      server.middlewares.use(editor);
    },
    // Les enregistrements de l'éditeur ne doivent pas recharger la page en cours d'édition.
    handleHotUpdate({ file }) { if (file.startsWith(dir)) return []; }
  };
}
