// « Importer une photo » : lance le moteur de reconstruction (moteur/cli.mjs) pour l'éditeur.
// Appelées par editor-server.mjs après son contrôle d'origine (écritures réservées à l'éditeur).
//   POST   /__editor/import?ia=oui|non&name=…   la photo (corps binaire JPEG ou PNG) : démarre le calcul
//   GET    /__editor/import/:id?depuis=N        avancement (etat.json) et nouvelles actions du journal
//   GET    /__editor/import/:id/fichier/:nom    scene.json et les modèles .glb du résultat
//   DELETE /__editor/import/:id                 arrête le calcul
//   GET    /__editor/import/:id/photo           la photo importée
//   POST   /__editor/import/:id/zone            objets visés par un contour de défaut
//   POST   /__editor/import/:id/analyser|corriger   examine le défaut, puis le corrige (moteur/corriger.mjs)
//   GET    /__editor/import/:id/analyser|corriger   avancement et résultat
// Un seul calcul à la fois. Le dossier de travail est hors du dépôt (~/.winterlight/imports/<id>).
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const MAX_PHOTO_BYTES = 40 * 1024 * 1024;
const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = join(projectRoot, 'moteur/cli.mjs');
const fixer = join(projectRoot, 'moteur/corriger.mjs');
const ID = /^[a-z0-9-]{1,40}$/;
const FILE = /^(scene\.json|[a-z0-9][a-z0-9._-]{0,120}\.glb|preuve-[a-z0-9-]{1,60}\.jpg|rendu\.jpg)$/i;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const failure = (status, message) => Object.assign(new Error(message), { status });
const photoExtension = bytes => bytes.length > 8 && bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? '.jpg'
  : bytes.subarray(0, 8).equals(PNG) ? '.png' : null;
// Le moteur nomme la scène d'après le fichier : on garde un nom lisible et sans danger.
const photoName = name => String(name ?? '').replace(/\.[^.]*$/, '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'photo';
const readJson = async path => { try { return JSON.parse(await readFile(path, 'utf8')); } catch { return null; } };

export function createImportRoutes({ workDir = join(homedir(), '.winterlight', 'imports'), command, graceMs = 8000 } = {}) {
  const jobs = new Map(); // id → calcul lancé par ce serveur
  let active = null;      // calcul en cours, ou 'réservé' pendant la réception d'une photo

  const running = job => job.child.exitCode === null && job.child.signalCode === null && !job.failed;

  // SIGTERM (le moteur ferme ses instruments et écrit « annulé »), puis SIGKILL s'il ne s'arrête pas.
  function kill(job) {
    if (!running(job)) return;
    job.child.kill('SIGTERM');
    const timer = setTimeout(() => job.child.kill('SIGKILL'), graceMs);
    timer.unref?.();
    job.closed.then(() => clearTimeout(timer));
  }

  async function start(req, res, url, { readBody, send }) {
    const ia = url.searchParams.get('ia') ?? 'non';
    if (!['oui', 'non'].includes(ia)) throw failure(400, 'Choix de l’assistant invalide (ia=oui ou ia=non).');
    const valider = url.searchParams.get('valider') ?? 'oui';
    if (!['oui', 'non'].includes(valider)) throw failure(400, 'Choix de validation invalide (valider=oui ou valider=non).');
    const champ = url.searchParams.get('champ') ?? '';
    if (champ && !(Number(champ) >= 12 && Number(champ) <= 110)) throw failure(400, 'Champ de caméra invalide.');
    if (!command && !existsSync(engine)) throw failure(501, 'Le moteur de reconstruction est absent de cette installation (moteur/cli.mjs).');
    if (active) throw failure(409, 'Une photo est déjà en cours de calcul. Attendez sa fin ou annulez-la.');
    if (Number(req.headers['content-length']) > MAX_PHOTO_BYTES) throw failure(413, 'Photo trop lourde (40 Mo au plus).');
    active = 'réservé';
    try {
      const bytes = await readBody(req, MAX_PHOTO_BYTES);
      const extension = photoExtension(bytes);
      if (!extension) throw failure(415, 'Seules les photos JPEG ou PNG sont acceptées.');
      const id = `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`, folder = join(workDir, id);
      const photo = join(folder, 'photo', `${photoName(url.searchParams.get('name'))}${extension}`);
      await mkdir(dirname(photo), { recursive: true });
      await writeFile(photo, bytes);
      const [program, ...args] = command?.({ photo, folder, ia, valider, champ })
        ?? [process.execPath, engine, photo, '--mode', 'approfondi', '--ia', ia, '--valider', valider, ...(champ ? ['--champ', champ] : []), '--sortie', folder];
      const child = spawn(program, args, { cwd: projectRoot, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, FORCE_COLOR: '0' } });
      const job = { id, folder, child, stderr: '', failed: null, cancelled: false };
      child.stderr.on('data', chunk => { job.stderr = (job.stderr + chunk).slice(-4000); });
      job.closed = new Promise(resolve => {
        child.on('error', error => { job.failed = error.message; resolve(); });
        child.on('close', resolve);
      }).then(() => { if (active === job) active = null; });
      active = job;
      jobs.set(id, job);
      send(res, 202, { id });
    } catch (error) {
      active = null;
      throw error;
    }
  }

  // Pourquoi un calcul arrêté n'a pas rendu de scène.
  function reason(job) {
    if (!job) return 'Le calcul a été interrompu (l’éditeur a été redémarré).';
    if (job.cancelled) return 'Calcul annulé.';
    if (job.failed) return `Le calcul n’a pas pu démarrer : ${job.failed}`;
    const last = job.stderr.trim().split('\n').pop();
    return last || `Le calcul s’est arrêté sans résultat (code ${job.child.exitCode ?? job.child.signalCode}).`;
  }

  async function state(id, url, folder) {
    const job = jobs.get(id);
    // « Vivant » est lu avant etat.json : un calcul qui finit entre les deux n'est pas pris pour un échec.
    const alive = !!job && running(job);
    const saved = await readJson(join(folder, 'etat.json'));
    const fini = !!saved?.fini || !alive;
    // Résultat écrit : un nouveau calcul est possible même si le processus tarde à sortir.
    if (saved?.fini && active === job) active = null;
    let erreur = saved?.erreur ?? (saved?.fini || alive ? null : reason(job));
    let modeles = [], problemes = [], verification = [], camera = null;
    if (fini && !erreur) {
      if (!existsSync(join(folder, 'scene.json'))) {
        erreur = 'Aucune scène n’a pu être construite à partir de cette photo (détoureur non installé, ou lieu non reconnu).';
      } else modeles = (await readdir(folder)).filter(name => /\.glb$/i.test(name) && FILE.test(name)).sort();
      problemes = (await readJson(join(folder, 'signalement.json')))?.problemes ?? [];
      const controle = await readJson(join(folder, 'verification.json'));
      verification = controle?.elements ?? []; camera = controle?.camera ?? null;
    }
    let journal = '';
    try { journal = await readFile(join(folder, 'actions.jsonl'), 'utf8'); } catch { /* pas encore de journal */ }
    const lines = journal.split('\n').slice(0, -1); // la dernière ligne peut être en cours d'écriture
    const actions = lines.slice(Math.max(0, Number(url.searchParams.get('depuis')) || 0))
      .map(line => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean);
    return {
      id, etape: saved?.etape ?? null, pourcent: saved?.pourcent ?? 0, restant_s: fini ? null : saved?.restant_s ?? null,
      fini, erreur, modeles, problemes, verification, camera, actions, suivant: lines.length
    };
  }

  // Défauts signalés : un seul travail à la fois, comme pour les calculs.
  const fixes = new Map(); // « id/mode » → { child, done, error }
  let fixing = false;

  async function body(req, readBody) {
    try { return JSON.parse((await readBody(req, 100_000)).toString('utf8')); }
    catch { throw failure(400, 'Demande illisible.'); }
  }

  async function photoPath(folder) {
    const name = (await readdir(join(folder, 'photo')).catch(() => [])).find(file => /\.(jpe?g|png)$/i.test(file));
    if (!name) throw failure(404, 'Photo introuvable.');
    return join(folder, 'photo', name);
  }

  async function zone(folder, request) {
    const masks = await readJson(join(folder, 'masques.json')), inventory = await readJson(join(folder, 'inventaire.json'));
    if (!masks || !inventory) throw failure(409, 'Ce calcul ne garde pas de quoi signaler un défaut.');
    const tool = await import(pathToFileURL(join(projectRoot, 'moteur/correction/zone.mjs')).href);
    const { w, h } = Object.values(masks)[0];
    let points;
    try { points = tool.lireZone(request); } catch (error) { throw failure(400, error.message); }
    const found = tool.elementsDeZone(inventory.elements, masks, tool.masquePolygone(points, w, h));
    return { elements: tool.contours(found, masks) };
  }

  async function missing(folder, request) {
    const inventory = await readJson(join(folder, 'inventaire.json'));
    if (!inventory) throw failure(409, 'Ce calcul ne garde pas de quoi signaler un défaut.');
    const tool = await import(pathToFileURL(join(projectRoot, 'moteur/io/signalement.mjs')).href);
    return { elements: tool.manquants(inventory.elements, (Array.isArray(request.ids) ? request.ids : []).filter(item => typeof item === 'string')) };
  }

  async function startFix(id, mode, folder, request) {
    if (active || fixing) throw failure(409, 'Une photo est déjà en cours de calcul. Attendez sa fin ou annulez-la.');
    if (!existsSync(join(folder, 'scene.json'))) throw failure(409, 'Ce calcul ne garde pas de quoi signaler un défaut.');
    fixing = true;
    try {
      const ask = join(folder, `demande-${mode}.json`), ia = request.ia === 'oui' ? 'oui' : 'non';
      await writeFile(ask, JSON.stringify(request));
      const child = spawn(process.execPath, [fixer, mode === 'corriger' ? 'appliquer' : 'analyser', folder, ask, '--ia', ia], { cwd: projectRoot, stdio: ['ignore', 'ignore', 'pipe'] });
      const job = { child, stderr: '', done: false, error: null };
      child.stderr.on('data', chunk => { job.stderr = (job.stderr + chunk).slice(-2000); });
      const end = code => { if (job.done) return; job.done = true; fixing = false; if (code) job.error = job.stderr.trim().split('\n').pop() || 'La correction a échoué.'; };
      child.on('error', () => end(1)); child.on('close', end);
      fixes.set(`${id}/${mode}`, job);
      // Le calcul d'une correction s'arrête avec l'éditeur, comme les autres.
      jobs.set(`${id}/${mode}`, { child, folder, closed: new Promise(resolve => child.on('close', resolve)) });
    } catch (error) { fixing = false; throw error; }
  }

  async function fixState(id, mode, folder) {
    const job = fixes.get(`${id}/${mode}`);
    if (!job) throw failure(404, 'Import introuvable.');
    if (!job.done) return { fini: false };
    if (job.error) return { fini: true, erreur: job.error };
    return { fini: true, erreur: null, resultat: await readJson(join(folder, `correction-${mode === 'corriger' ? 'appliquer' : 'analyser'}.json`)) };
  }

  async function handle(req, res, url, { readBody, send }) {
    const [, , resource, id, action, name] = url.pathname.split('/').map(part => decodeURIComponent(part));
    if (resource !== 'import') return false;
    const method = req.method;
    if (!id) {
      if (method !== 'POST') return false;
      await start(req, res, url, { readBody, send });
      return true;
    }
    if (!ID.test(id)) throw failure(400, 'Identifiant d’import invalide.');
    const folder = join(workDir, id);
    if (!jobs.has(id) && !existsSync(folder)) throw failure(404, 'Import introuvable.');
    if (method === 'GET' && !action) { send(res, 200, await state(id, url, folder)); return true; }
    if (method === 'GET' && action === 'photo') {
      const path = await photoPath(folder);
      res.statusCode = 200;
      res.setHeader('Content-Type', path.endsWith('.png') ? 'image/png' : 'image/jpeg');
      res.setHeader('Cache-Control', 'no-store');
      createReadStream(path).pipe(res);
      return true;
    }
    if (method === 'POST' && action === 'manquants') { send(res, 200, await missing(folder, await body(req, readBody))); return true; }
    if (method === 'POST' && action === 'zone') { send(res, 200, await zone(folder, await body(req, readBody))); return true; }
    if (action === 'analyser' || action === 'corriger') {
      if (method === 'POST') { await startFix(id, action, folder, await body(req, readBody)); send(res, 202, { id }); return true; }
      if (method === 'GET') { send(res, 200, await fixState(id, action, folder)); return true; }
    }
    if (method === 'GET' && action === 'fichier') {
      if (!FILE.test(name ?? '')) throw failure(400, 'Nom de fichier refusé.');
      const path = join(folder, name);
      if (!existsSync(path)) throw failure(404, 'Fichier introuvable.');
      res.statusCode = 200;
      res.setHeader('Content-Type', name.endsWith('.json') ? 'application/json; charset=utf-8' : name.endsWith('.jpg') ? 'image/jpeg' : 'model/gltf-binary');
      res.setHeader('Cache-Control', 'no-store');
      createReadStream(path).pipe(res);
      return true;
    }
    if (method === 'DELETE' && !action) {
      const job = jobs.get(id);
      if (job && running(job)) { job.cancelled = true; kill(job); await job.closed; }
      send(res, 200, { id });
      return true;
    }
    return false;
  }

  // Fermeture de l'éditeur : aucun calcul ne doit lui survivre.
  const onExit = () => { for (const job of jobs.values()) if (running(job)) job.child.kill('SIGTERM'); };
  process.once('exit', onExit);
  return { handle, stop() { for (const job of jobs.values()) kill(job); process.off('exit', onExit); } };
}
