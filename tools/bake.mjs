#!/usr/bin/env node
// Précalcul photographique AU BUILD (poste de développement ou CI) : l'application
// installée ne précalcule jamais, elle diffuse les boucles livrées dans baked/.
// Chaque variante du catalogue (content/bake-catalog.json) est rendue caméra fixe
// avec le moteur de l'application, image par image (sous-échantillonnage, flou de
// bougé, raccord de boucle), en PNG sans perte, puis encodée en vidéo H.264 (mp4)
// avec une affiche WebP. baked/index.json permet à l'application de les retrouver.
//
//   npm run bake                                     tout le catalogue (incrémental)
//   npm run bake -- --variants tree,photo-03         quelques variantes
//   npm run bake -- --shard 2/6                      2e part sur 6 (CI)
//   npm run bake -- --variants tree --preset draft --seconds 1 --size 640x360 --out /tmp/baked
//   npm run bake -- --scenes tree,forest             compatibilité : variantes ad hoc par scène
//   npm run bake -- --reindex                        reconstruit l'index après fusion d'artefacts CI
//   npm run bake -- --stale                          ids des variantes absentes ou périmées (rien n'est calculé)
//   npm run bake -- --stale --manifests-only --out d   idem en ne lisant que les manifestes (sans vidéos)
//   npm run bake -- --check                          échoue si une variante est absente ou périmée
//   npm run bake -- --hash                           affiche l'empreinte du code de rendu
//   npm run bake -- --hash --variants tree           « id codeHash contentHash » par variante (contentHash « - » si aucune dépendance)
//   npm run bake -- --timeout 900 --retries 2        délai d'inactivité (s, défaut 300) et nouveaux essais par variante (défaut 1)
//
// Fiabilité : un verrou par variante (.<id>.lock) empêche deux précalculs simultanés de la même
// boucle dans le même dossier ; Ctrl+C / SIGTERM arrête Chromium et ffmpeg et supprime les images
// intermédiaires ; une page figée est abandonnée après --timeout secondes sans progrès ; chaque
// boucle est refusée si une image est noire ou si la vidéo relue n'a pas le bon nombre d'images.
// L'échec d'une variante n'empêche pas les suivantes (code de sortie 1 à la fin).
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync, rmdirSync, rmSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { hostname } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BAKE_PRESETS, INDEX_FORMAT, bakeFresh, bakeSize, createManifest, parseCatalog, parseShard, shardItems, validManifest,
  visualKey, visualSettings } from '../src/photo-bake.js';
import { SCENES, validateSettings } from '../src/settings.js';

const root = resolve(import.meta.dirname, '..');

// Empreinte du code qui produit l'image : un changement de rendu invalide les boucles en cache.
// Les fichiers d'interface (panneaux, langues, lecteur, système) n'en font pas partie, ni le
// contenu propre à chaque variante (scènes, modèles, sapins, composants) : celui-ci entre dans
// l'empreinte de contenu de la seule variante qui en dépend (variantContentHash).
const UI_ONLY = new Set(['app.js', 'main.js', 'onboarding.js', 'i18n.js', 'icons.js', 'style.css', 'theme.css', 'diagnostics.js',
  'host-rules.js', 'audio.js', 'wallpaper.js', 'photo-player.js', 'photo-store.js', 'performance.js',
  // Interface seulement : ne changent aucune image précalculée (page Créer, bibliothèque, préréglages, recommandations).
  'creator-panel.js', 'library-panel.js', 'library-runtime.js', 'presets.js', 'recommend.js', 'rotation.js', 'ambient-view.js']);
const PER_VARIANT = new Set(['scenes', 'models', 'trees', 'components']);
const normalize = (path, bytes) => /\.(js|mjs|json|glsl|css|svg|txt|md|gltf)$/.test(path) ? Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n')) : bytes;
async function files(dir, skip = () => false) {
  if (!existsSync(dir)) return [];
  const list = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (skip(path, entry)) continue;
    if (entry.isDirectory()) list.push(...await files(path, skip)); else list.push(path);
  }
  return list;
}
export async function renderCodeHash() {
  const hash = createHash('sha256');
  const sources = [
    ...await files(join(root, 'src'), (path, entry) => entry.isDirectory() ? ['locales', 'editor'].includes(entry.name) : UI_ONLY.has(entry.name)),
    ...await files(join(root, 'content'), (path, entry) => entry.name === 'bake-catalog.json' ||
      (entry.isDirectory() && relative(join(root, 'content'), path).split(/[\\/]/).length === 1 && PER_VARIANT.has(entry.name))),
    join(root, 'tools', 'bake.mjs')
  ].sort((a, b) => relative(root, a).split(/[\\/]/).join('/') < relative(root, b).split(/[\\/]/).join('/') ? -1 : 1);
  // Identique sur tous les systèmes : séparateurs « / » et fins de ligne LF (checkout Windows en CRLF).
  for (const path of sources) {
    const bytes = await readFile(path);
    const text = normalize(path, bytes);
    hash.update(relative(root, path).split(/[\\/]/).join('/')).update('\0').update(text).update('\0');
  }
  const lock = JSON.parse(await readFile(join(root, 'package-lock.json'), 'utf8'));
  hash.update(`three@${lock.packages?.['node_modules/three']?.version}`);
  return hash.digest('hex').slice(0, 16);
}

// --- Empreinte de contenu d'une variante --------------------------------------------------
const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const MODEL_PATH = /^content\/models\/[a-z0-9][a-z0-9._-]{0,80}$/i;
async function readJson(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return null; }
}
function modelRefs(value, found) {
  if (typeof value === 'string') { if (MODEL_PATH.test(value)) found.add(basename(value)); }
  else if (Array.isArray(value)) value.forEach(item => modelRefs(item, found));
  else if (value && typeof value === 'object') Object.values(value).forEach(item => modelRefs(item, found));
  return found;
}

// Fichiers de content/ dont dépend réellement l'image d'une variante (chemins relatifs à content/) :
// sa scène, les sapins (éléments « tree » et réglage treeModel), les composants (réglages
// « <famille>Model ») et les modèles .glb/.gltf qu'ils référencent. Un fichier absent (sapin ou
// composant intégré à l'application) n'est pas une dépendance ; un modèle référencé absent l'est.
export async function variantContentDeps(contentDir, variant, settings = variant.settings ?? {}) {
  const deps = new Set(), json = [];
  const add = async rel => {
    const data = await readJson(join(contentDir, rel));
    if (data === null) return;
    deps.add(rel); json.push(data);
    return data;
  };
  const trees = new Set();
  if (typeof variant.scene === 'string' && ID.test(variant.scene)) {
    const scene = await add(`scenes/${variant.scene}.json`);
    for (const element of Array.isArray(scene?.elements) ? scene.elements : []) {
      if (element?.type === 'tree' && typeof element.params?.model === 'string') trees.add(element.params.model);
    }
  }
  for (const [key, value] of Object.entries(settings ?? {})) {
    if (typeof value !== 'string' || !ID.test(value) || !/^[a-z][a-zA-Z0-9]*Model$/.test(key)) continue;
    if (key === 'treeModel') trees.add(value);
    else await add(`components/${key.slice(0, -'Model'.length)}/${value}.json`);
  }
  for (const tree of trees) if (ID.test(tree)) await add(`trees/${tree}.json`);
  const models = new Set();
  json.forEach(data => modelRefs(data, models));
  for (const model of models) {
    deps.add(`models/${model}`);
    if (model.endsWith('.gltf')) {
      const gltf = await readJson(join(contentDir, 'models', model));
      for (const uri of [...(gltf?.buffers || []), ...(gltf?.images || [])].map(item => item?.uri)) {
        if (typeof uri === 'string' && /^[a-z0-9][a-z0-9._-]{0,80}$/i.test(uri)) deps.add(`models/${uri}`);
      }
    }
  }
  return [...deps].sort();
}

// Empreinte (16 hex) des fichiers de contenu d'une variante, ou null si elle n'en a aucun.
export async function variantContentHash(contentDir, variant, settings) {
  const deps = await variantContentDeps(contentDir, variant, settings);
  if (!deps.length) return null;
  const hash = createHash('sha256');
  for (const rel of deps) {
    const path = join(contentDir, rel);
    hash.update(`content/${rel}`).update('\0');
    hash.update(existsSync(path) ? normalize(path, await readFile(path)) : '\0absent').update('\0');
  }
  return hash.digest('hex').slice(0, 16);
}

async function readManifest(dir, { requireVideo = true } = {}) {
  try {
    const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
    return validManifest(manifest) && (!requireVideo || existsSync(join(dir, manifest.video))) ? manifest : null;
  } catch { return null; }
}

// Écriture atomique (fichier temporaire puis renommage) : deux précalculs parallèles dans le même
// dossier (file planifiée, éditeur, terminal) ne peuvent pas produire un index.json tronqué.
export async function writeFileAtomic(path, text) {
  const tmp = `${path}.${process.pid}.${Date.now().toString(36)}.tmp`;
  await writeFile(tmp, text);
  try { await rename(tmp, path); } catch (error) { await rm(tmp, { force: true }); throw error; }
}

// L'index est reconstruit à partir des manifestes présents (après fusion des artefacts CI aussi).
export async function writeIndex(out) {
  const entries = [];
  for (const dir of existsSync(out) ? await readdir(out, { withFileTypes: true }) : []) {
    if (!dir.isDirectory() || dir.name.startsWith('.')) continue;
    const manifest = await readManifest(join(out, dir.name));
    if (!manifest) continue;
    entries.push({ id: manifest.variant ?? dir.name, dir: dir.name, scene: manifest.scene, label: manifest.label ?? null,
      visualKey: manifest.key, settings: manifest.settings, width: manifest.width, height: manifest.height,
      fps: manifest.fps, frames: manifest.frames, duration: manifest.duration, video: manifest.video,
      poster: manifest.poster, bytes: manifest.bytes });
  }
  entries.sort((a, b) => a.id.localeCompare(b.id));
  await mkdir(out, { recursive: true });
  await writeFileAtomic(join(out, 'index.json'), `${JSON.stringify({ format: INDEX_FORMAT, entries }, null, 1)}\n`);
  return entries;
}

// --- Verrou par variante ------------------------------------------------------------------
// Deux précalculs de la même variante dans le même dossier (bouton de l'éditeur + file planifiée,
// deux terminaux) écrasaient mutuellement leurs images. Le verrou (fichier .<id>.lock créé de façon
// exclusive) porte le pid et la machine : un verrou dont le processus n'existe plus est repris.
export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}
export async function acquireLock(out, id, { pid = process.pid, host = hostname() } = {}) {
  await mkdir(out, { recursive: true });
  const path = join(out, `.${id}.lock`);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await writeFile(path, JSON.stringify({ pid, host, started: new Date().toISOString() }), { flag: 'wx' });
      return { path, release: () => rm(path, { force: true }) };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const holder = await readJson(path);
      if (holder && holder.host === host && pidAlive(holder.pid)) {
        throw Object.assign(new Error(`« ${id} » est déjà en cours de précalcul dans ce dossier (processus ${holder.pid}, depuis ${holder.started}). ` +
          'Attendez sa fin ou arrêtez-le avant de relancer.'), { code: 'BAKE_LOCKED' });
      }
      if (holder && holder.host !== host) {
        throw Object.assign(new Error(`« ${id} » est verrouillé par la machine ${holder.host} (processus ${holder.pid}). ` +
          `Supprimez ${path} si ce précalcul n'existe plus.`), { code: 'BAKE_LOCKED' });
      }
      await rm(path, { force: true }); // verrou orphelin (processus disparu, ou fichier illisible)
    }
  }
  throw new Error(`Impossible de verrouiller « ${id} » (${path}).`);
}

// Restes d'un précalcul interrompu brutalement (images intermédiaires, vidéo partielle).
export async function cleanLeftovers(out, id) {
  await rm(join(out, `.frames-${id}`), { recursive: true, force: true });
  for (const name of ['loop.mp4.part.mp4', 'poster.webp.part.webp']) await rm(join(out, id, name), { force: true });
}

// Contrôle des images produites (luminance moyenne 0–255 de chaque image de la boucle) :
// renvoie un message d'erreur en français, ou null si la boucle est exploitable.
export function lumaProblem(luma, frames) {
  if (!Array.isArray(luma) || luma.length !== frames || luma.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
    return `images manquantes (${Array.isArray(luma) ? luma.filter(value => typeof value === 'number').length : 0} sur ${frames}).`;
  }
  const max = Math.max(...luma);
  if (max < 1.5) return 'toutes les images sont noires : la scène ne s’est pas affichée (contexte WebGL perdu, scène vide ou non chargée).';
  const black = luma.map((value, i) => [value, i]).filter(([value]) => value < Math.min(1.5, max * .05)).map(([, i]) => i);
  if (black.length) return `${black.length} image(s) noire(s) dans la boucle (dont l’image ${black[0]}) : rendu interrompu en cours de route.`;
  return null;
}

// --- Processus externes (ffmpeg) -----------------------------------------------------------
const children = new Set();
function run(command, args, { timeout = 15 * 60_000, stdout = false } = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', stdout ? 'pipe' : 'ignore', 'pipe'] });
    children.add(child);
    let log = '', output = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); log += `\n(arrêté après ${Math.round(timeout / 1000)} s sans se terminer)`; }, timeout);
    child.stderr.on('data', chunk => { log = (log + chunk).slice(-4000); });
    child.stdout?.on('data', chunk => { output += chunk; });
    child.on('error', error => { clearTimeout(timer); children.delete(child); reject(new Error(`${basename(command)} n’a pas pu être lancé : ${error.message}`)); });
    child.on('close', code => {
      clearTimeout(timer); children.delete(child);
      if (code === 0) resolvePromise({ output, log }); else reject(new Error(`${basename(command)} a échoué (code ${code}) :\n${log.trim()}`));
    });
  });
}

// Relit entièrement la vidéo encodée (décodage complet, sans sortie) et compte ses images :
// une vidéo tronquée, illisible ou d'une durée inattendue n'est jamais livrée.
export async function verifyVideo(ffmpeg, video, { frames, fps }) {
  const { output, log } = await run(ffmpeg, ['-v', 'error', '-i', video, '-map', '0:v:0', '-f', 'framecrc', '-'], { stdout: true, timeout: 5 * 60_000 });
  if (log.trim()) throw new Error(`la vidéo encodée contient des erreurs de décodage :\n${log.trim().slice(-800)}`);
  const lines = output.split('\n').filter(line => line && !line.startsWith('#'));
  if (lines.length !== frames) throw new Error(`la vidéo encodée compte ${lines.length} image(s) au lieu de ${frames} (durée attendue ${(frames / fps).toFixed(2)} s).`);
  return lines.length;
}

// Chemin lisible dans le journal : relatif au projet s'il y est, absolu sinon.
const shown = path => { const rel = relative(root, path); return rel && !rel.startsWith('..') ? rel : path; };
const formatError = error => String(error?.message || error).replace(/^(page\.evaluate|Error): /, '').trim();

async function main() {
const { values } = parseArgs({ options: {
  catalog: { type: 'string' },
  content: { type: 'string', default: 'content' },
  variants: { type: 'string' },
  scenes: { type: 'string' },
  shard: { type: 'string' },
  preset: { type: 'string' },
  size: { type: 'string' },
  seconds: { type: 'string' },
  settings: { type: 'string' },
  out: { type: 'string', default: 'baked' },
  crf: { type: 'string', default: '10' },
  gpu: { type: 'boolean', default: false },
  force: { type: 'boolean', default: false },
  'keep-frames': { type: 'boolean', default: false },
  timeout: { type: 'string', default: '300' },
  retries: { type: 'string', default: '1' },
  reindex: { type: 'boolean', default: false },
  hash: { type: 'boolean', default: false },
  stale: { type: 'boolean', default: false },
  check: { type: 'boolean', default: false },
  'manifests-only': { type: 'boolean', default: false },
  list: { type: 'boolean', default: false }
} });
const out = resolve(root, values.out);
const contentDir = resolve(root, values.content);
// --hash seul : empreinte du code de rendu (compatibilité) ; avec --variants : par variante.
const codeHashOnly = await renderCodeHash();
if (values.hash && !values.variants && !values.scenes) { console.log(codeHashOnly); process.exit(0); }
if (values.reindex) {
  const entries = await writeIndex(out);
  console.log(`${entries.length} boucle(s) indexée(s) dans ${join(out, 'index.json')}`);
  process.exit(0);
}

// Variantes : catalogue (par défaut) ou, pour compatibilité, une variante ad hoc par scène.
const catalog = parseCatalog(JSON.parse(await readFile(resolve(root, values.catalog ?? join(contentDir, 'bake-catalog.json')), 'utf8')), validateSettings, SCENES);
const preset = values.preset ?? catalog.preset;
if (!BAKE_PRESETS[preset]) throw new Error(`Préréglage inconnu : ${preset}`);
const [width, height] = values.size ? values.size.split('x').map(Number) : [catalog.width, catalog.height];
if (!(width > 0 && height > 0)) throw new Error(`Définition invalide : ${values.size}`);
const seconds = values.seconds === undefined ? undefined : Number(values.seconds);
if (seconds !== undefined && !(seconds > 0)) throw new Error(`Durée invalide : ${values.seconds}`);
const overrides = values.settings ? JSON.parse(await readFile(values.settings, 'utf8')) : {};
let variants = catalog.variants;
if (values.scenes) {
  const scenes = values.scenes.split(',').map(scene => scene.trim()).filter(Boolean);
  for (const scene of scenes) if (!SCENES.includes(scene)) throw new Error(`Scène inconnue : ${scene}`);
  variants = scenes.map(scene => variants.find(variant => variant.scene === scene) ?? { id: scene, scene, label: scene, settings: validateSettings({ scene }) });
}
if (values.variants) {
  const ids = values.variants.split(',').map(id => id.trim()).filter(Boolean);
  for (const id of ids) if (!variants.some(variant => variant.id === id)) throw new Error(`Variante inconnue : ${id}`);
  variants = variants.filter(variant => ids.includes(variant.id));
}
variants = shardItems(variants, parseShard(values.shard));
if (values.list) { for (const variant of variants) console.log(variant.id); process.exit(0); }
if (values.hash) {
  // Une ligne par variante : « id codeHash contentHash » (« - » : aucune dépendance de contenu).
  for (const variant of variants) {
    const settings = validateSettings({ ...variant.settings, ...overrides, scene: variant.scene });
    console.log(`${variant.id} ${codeHashOnly} ${await variantContentHash(contentDir, variant, settings) ?? '-'}`);
  }
  process.exit(0);
}

const codeHash = codeHashOnly;
const size = bakeSize(width, height, BAKE_PRESETS[preset].megapixels);
const crf = Number(values.crf);
if (!(crf >= 0 && crf <= 51)) throw new Error(`CRF invalide : ${values.crf}`);
const inactivity = Number(values.timeout) * 1000;
if (!(inactivity >= 10_000)) throw new Error(`Délai d’inactivité invalide : ${values.timeout} (en secondes, au moins 10).`);
const retries = Number(values.retries);
if (!(Number.isInteger(retries) && retries >= 0 && retries <= 5)) throw new Error(`Nombre d’essais invalide : ${values.retries} (0 à 5).`);
const jobs = [];
for (const variant of variants) {
  const settings = validateSettings({ ...variant.settings, ...overrides, scene: variant.scene, renderMode: 'photographic', bakeQuality: preset });
  const key = visualKey(settings);
  const contentHash = await variantContentHash(contentDir, variant, settings);
  const dir = join(out, variant.id);
  const existing = values.force || seconds ? null : await readManifest(dir, { requireVideo: !values['manifests-only'] });
  if (existing && existing.key === key && existing.preset === preset && bakeFresh(existing, { codeHash, contentHash }) &&
      existing.width === size.width && existing.height === size.height) {
    if (!values.stale) console.log(`${variant.id} : déjà à jour (${existing.width}×${existing.height}, ${preset})`);
    continue;
  }
  jobs.push({ variant, settings, key, dir, contentHash });
}
// --stale : ids à (re)calculer, un par ligne (planification CI) ; --check : échec si une boucle manque.
if (values.stale) { for (const { variant } of jobs) console.log(variant.id); process.exit(0); }
if (values.check) {
  if (!jobs.length) { console.log(`${variants.length} boucle(s) à jour.`); process.exit(0); }
  console.error(`Boucles absentes ou périmées : ${jobs.map(job => job.variant.id).join(', ')}.\n` +
    'En CI : lancez d’abord le workflow « Précalcul » (Actions → Précalcul → Run workflow).\n' +
    'En local : npm run bake (GPU de la machine) ou npm run bake:pull (boucles publiées par la CI).');
  process.exit(1);
}

const failures = [];
if (jobs.length) await renderJobs(jobs, { out, preset, size, seconds, crf, codeHash, gpu: values.gpu, keepFrames: values['keep-frames'],
  timeout: inactivity, retries, failures });
const entries = await writeIndex(out);
console.log(`${entries.length} boucle(s) indexée(s) dans ${shown(join(out, 'index.json'))}`);
if (failures.length) {
  console.error(`\nÉchec du précalcul de ${failures.length} variante(s) sur ${jobs.length} :`);
  for (const { id, error } of failures) console.error(`  - ${id} : ${error}`);
  process.exitCode = 1;
}
}

// --- Rendu ---------------------------------------------------------------------------------
// Journal : sur un terminal, la progression se réécrit sur une ligne ; sinon (éditeur, file
// planifiée, CI) une ligne par pour-cent, lisible dans un journal.
const tty = !!process.stdout.isTTY;
function status(text, { line = false } = {}) {
  if (tty) process.stdout.write(`\r${text}${line ? '\n' : '   '}`);
  else process.stdout.write(`${text}\n`);
}

// Annulation (SIGINT/SIGTERM : Ctrl+C, bouton de l'éditeur, file planifiée, sortie fermée) : Chromium
// et ffmpeg sont arrêtés, les images intermédiaires et les verrous supprimés, aucune boucle partielle
// n'est indexée. Un second signal force l'arrêt.
const cleanups = new Set();     // nettoyages asynchrones (navigateur, serveur)
const syncCleanups = new Set(); // nettoyages de fichiers, synchrones : faits même en cas de sortie forcée
let cancelling = false;
async function cancel(reason) {
  if (cancelling) { process.exit(130); return; }
  cancelling = true;
  try { process.stderr.write(`\nPrécalcul annulé (${reason}) : arrêt de Chromium et ffmpeg, nettoyage…\n`); } catch { /* sortie fermée */ }
  for (const child of children) child.kill('SIGKILL');
  for (const cleanup of syncCleanups) { try { cleanup(); } catch { /* au mieux */ } }
  const force = setTimeout(() => process.exit(130), 10_000); force.unref();
  for (const cleanup of [...cleanups].reverse()) { try { await cleanup(); } catch { /* au mieux */ } }
  for (const cleanup of syncCleanups) { try { cleanup(); } catch { /* au mieux */ } }
  try { process.stderr.write('Aucune boucle partielle n’a été conservée.\n'); } catch { /* sortie fermée */ }
  process.exit(130);
}
const ownSignalHandlers = new Set();
function installSignalHandlers() {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    const handler = () => cancel(signal);
    ownSignalHandlers.add(handler);
    process.on(signal, handler);
  }
  // Le lanceur (éditeur, file) a disparu : écrire dans un tube fermé ne doit pas laisser Chromium orphelin.
  process.stdout.on('error', () => cancel('sortie fermée'));
  process.stderr.on('error', () => {});
}

const withTimeout = (promise, ms, message) => {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); })])
    .finally(() => clearTimeout(timer));
};

async function renderJobs(jobs, { out, preset, size, seconds, crf, codeHash, gpu, keepFrames, timeout, retries, failures }) {
  installSignalHandlers();
  const ffmpeg = (await import('ffmpeg-static')).default;
  if (!ffmpeg || !existsSync(ffmpeg)) throw new Error('ffmpeg introuvable : installez les dépendances de développement (npm install, paquet ffmpeg-static).');
  const { createServer } = await import('vite');
  const { chromium } = await import('@playwright/test');
  status('Démarrage du serveur de rendu…', { line: true });
  const server = await withTimeout(createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, clearScreen: false }),
    60_000, 'Le serveur Vite n’a pas démarré en 60 s.');
  cleanups.add(() => server.close());
  await server.listen();
  // Vite quitte aussitôt sur SIGTERM : son gestionnaire est retiré, l'annulation ci-dessus ferme
  // le serveur elle-même après avoir arrêté Chromium et supprimé les images intermédiaires.
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    for (const listener of process.listeners(signal)) if (!ownSignalHandlers.has(listener)) process.off(signal, listener);
  }
  const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
  let browser = null;
  // Sans GPU (CI), Chromium rend en logiciel avec SwiftShader : plus lent mais identique.
  const launch = async () => {
    status(`Lancement de Chromium (${gpu ? 'GPU' : 'rendu logiciel SwiftShader, lent'})…`, { line: true });
    try {
      // Les signaux sont gérés ici (nettoyage complet), pas par Playwright qui quitterait aussitôt.
      browser = await chromium.launch({ timeout: 90_000, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false, args: gpu ? ['--enable-gpu', '--ignore-gpu-blocklist']
        : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    } catch (error) {
      throw new Error(`Chromium n’a pas pu être lancé (npx playwright install chromium ?) : ${formatError(error).split('\n')[0]}`);
    }
  };
  cleanups.add(() => browser?.close());
  try {
    for (const job of jobs) {
      let lock;
      try { lock = await acquireLock(out, job.variant.id); }
      catch (error) { console.error(`${job.variant.id} : ${error.message}`); failures.push({ id: job.variant.id, error: error.message }); continue; }
      const id = job.variant.id;
      const releaseLock = () => lock.release();
      const cleanFrames = () => cleanLeftovers(out, id);
      const cleanSync = () => {
        if (!keepFrames) rmSync(join(out, `.frames-${id}`), { recursive: true, force: true });
        for (const name of ['loop.mp4.part.mp4', 'poster.webp.part.webp']) rmSync(join(out, id, name), { force: true });
        rmSync(lock.path, { force: true });
        try { rmdirSync(join(out, id)); } catch { /* dossier non vide (boucle précédente) : conservé */ }
      };
      syncCleanups.add(cleanSync);
      try {
        for (let attempt = 0; ; attempt++) {
          try {
            if (!browser?.isConnected()) await launch();
            await renderVariant(job, { browser, origin, ffmpeg, out, preset, size, seconds, crf, codeHash, keepFrames, timeout });
            break;
          } catch (error) {
            const message = formatError(error);
            if (cancelling) return;
            if (attempt < retries && error.retryable !== false) {
              console.error(`\n${job.variant.id} : ${message}\n${job.variant.id} : nouvel essai (${attempt + 2}/${retries + 1})…`);
              // Navigateur planté ou bloqué : on repart d'un Chromium neuf.
              if (error.restartBrowser) { await browser?.close().catch(() => {}); browser = null; }
              continue;
            }
            console.error(`\n${job.variant.id} : échec — ${message}`);
            failures.push({ id: job.variant.id, error: message.split('\n')[0] });
            if (error.restartBrowser) { await browser?.close().catch(() => {}); browser = null; }
            break;
          }
        }
      } finally {
        if (!keepFrames) await cleanFrames().catch(() => {});
        await releaseLock().catch(() => {});
        syncCleanups.delete(cleanSync);
        // Index à jour après chaque variante : une interruption ne perd pas les boucles déjà faites.
        await writeIndex(out).catch(error => console.error(`Index non écrit : ${error.message}`));
      }
    }
  } finally {
    await browser?.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

async function renderVariant({ variant, settings, key, dir, contentHash }, { browser, origin, ffmpeg, out, preset, size, seconds, crf, codeHash, keepFrames, timeout }) {
  const started = Date.now();
  const id = variant.id;
  const frames = join(out, `.frames-${id}`);
  await cleanLeftovers(out, id);
  await mkdir(frames, { recursive: true });
  status(`${id} : chargement de la scène…`, { line: !tty });
  const page = await browser.newPage({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 });
  const errors = [], warnings = [];
  let lastActivity = Date.now(), lastPercent = -1, written = 0;
  // Chien de garde : sans progrès pendant `timeout` (GPU bloqué, page figée), la page est fermée.
  let watchdogReject;
  const watchdog = new Promise((_, reject) => { watchdogReject = reject; });
  const timer = setInterval(() => {
    if (Date.now() - lastActivity > timeout) {
      watchdogReject(Object.assign(new Error(`aucun progrès depuis ${Math.round(timeout / 1000)} s (GPU bloqué ou page figée). ` +
        'Augmentez --timeout pour un rendu logiciel très lent.'), { restartBrowser: true }));
    }
  }, 1000);
  let onDisconnect;
  const crashed = new Promise((_, reject) => {
    page.on('crash', () => reject(Object.assign(new Error('la page de rendu a planté (mémoire GPU insuffisante ?).'), { restartBrowser: true })));
    onDisconnect = () => reject(Object.assign(new Error('Chromium s’est arrêté inopinément.'), { restartBrowser: true }));
    browser.on('disconnected', onDisconnect);
  });
  watchdog.catch(() => {}); crashed.catch(() => {});
  try {
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') warnings.push(message.text()); });
    // Ressource manquante (texture, photo de référence, modèle) : l'image serait fausse.
    page.on('response', response => {
      const url = response.url();
      if (response.status() >= 400 && url.startsWith(origin) && !/\/favicon\.ico$/.test(url)) errors.push(`ressource introuvable (${response.status()}) : ${url.slice(origin.length)}`);
    });
    page.on('requestfailed', request => {
      if (request.url().startsWith(origin)) errors.push(`chargement impossible : ${request.url().slice(origin.length)} (${request.failure()?.errorText})`);
    });
    await page.route(`${origin}/__bake`, route => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><html><body style="margin:0"><canvas style="width:100vw;height:100vh;display:block"></canvas></body></html>' }));
    await page.goto(`${origin}/__bake`, { timeout: 60_000 });
    await page.exposeFunction('__writeBakeFrame', async (name, base64) => {
      if (!/^frame-\d{4}\.png$/.test(name)) throw new Error(`nom d’image inattendu : ${name}`);
      await writeFile(join(frames, name), Buffer.from(base64, 'base64'));
      written++; lastActivity = Date.now();
    });
    await page.exposeFunction('__bakeProgress', progress => {
      lastActivity = Date.now();
      const percent = Math.floor(progress * 100);
      if (percent !== lastPercent) { lastPercent = percent; status(`${id} : ${percent} %`); }
    });
    await page.exposeFunction('__bakeStage', text => { lastActivity = Date.now(); status(`${id} : ${text}`, { line: !tty }); });
    const evaluation = page.evaluate(async ({ settings, preset, width, height, seconds }) => {
      const { Engine } = await import('/src/engine.js');
      const { bakeLoop } = await import('/src/photo-baker.js');
      const { BAKE_PRESETS, photographicSettings } = await import('/src/photo-bake.js');
      if (seconds) BAKE_PRESETS[preset] = { ...BAKE_PRESETS[preset], seconds, overlap: Math.min(BAKE_PRESETS[preset].overlap, Math.round(BAKE_PRESETS[preset].fps * seconds / 2)) };
      const errors = [];
      const controller = new AbortController();
      await window.__bakeStage('construction de la scène et des textures…');
      // Le moteur rend la scène telle quelle (mode temps réel) : c'est cet outil qui précalcule.
      // Sans grain : un bruit différent à chaque image ne s'encode pas (l'encodeur le fige puis le
      // rafraîchit à chaque image clé, d'où un pompage visible). Le lecteur l'ajoute à l'affichage.
      // Une erreur du moteur (contexte WebGL perdu, texture ou modèle introuvable) arrête aussitôt
      // le précalcul au lieu de produire une boucle fausse.
      const engine = new Engine(document.querySelector('canvas'), photographicSettings({ ...settings, grain: 0, renderMode: 'realtime' }),
        message => { errors.push(message); controller.abort(); });
      engine.setRunning(false);
      const toBase64 = blob => new Promise((done, fail) => {
        const reader = new FileReader();
        reader.onload = () => done(String(reader.result).split(',')[1]);
        reader.onerror = () => fail(reader.error);
        reader.readAsDataURL(blob);
      });
      try {
        await window.__bakeStage('attente des textures et modèles…');
        const baked = await bakeLoop(engine, preset, { width, height, frameType: 'image/png', onProgress: window.__bakeProgress, signal: controller.signal,
          onFrame: async (index, blob) => window.__writeBakeFrame(`frame-${String(index).padStart(4, '0')}.png`, await toBase64(blob)) });
        return { ...baked, blobs: undefined, errors };
      } catch (error) {
        if (errors.length) return { errors };
        throw error;
      } finally { engine.dispose(); }
    }, { settings, preset, width: size.width, height: size.height, seconds });
    evaluation.catch(() => {});
    const result = await Promise.race([evaluation, watchdog, crashed]);
    const problems = [...new Set([...(result.errors ?? []), ...errors])];
    if (problems.length) throw new Error(problems.join('\n'));
    if (result.type !== 'image/png') throw new Error(`images intermédiaires non PNG (${result.type}).`);
    if (written !== result.frames) throw new Error(`${written} image(s) écrite(s) sur ${result.frames}.`);
    const dark = lumaProblem(result.luma, result.frames);
    if (dark) throw new Error(dark);
    clearInterval(timer);
    await page.close().catch(() => {});

    // H.264 High, yuv420p BT.709, qualité constante élevée (CRF 10), moov en tête pour une lecture
    // immédiate. Une seule image clé par boucle, de même quantification que les images prédites
    // (ipratio/pbratio = 1) : sur une scène fixe, chaque image clé supplémentaire « pompait »
    // (détails et bruit rafraîchis d'un coup, SSIM 0,987 contre 0,9999 entre images voisines).
    // Le lecteur ne recherche jamais ailleurs qu'au début de la boucle.
    status(`${id} : encodage vidéo…`, { line: !tty });
    await mkdir(dir, { recursive: true });
    const video = join(dir, 'loop.mp4'), poster = join(dir, 'poster.webp');
    const partVideo = `${video}.part.mp4`, partPoster = `${poster}.part.webp`;
    await run(ffmpeg, ['-y', '-loglevel', 'error', '-framerate', String(result.fps), '-i', join(frames, 'frame-%04d.png'),
      '-frames:v', String(result.frames), '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-profile:v', 'high',
      '-pix_fmt', 'yuv420p', '-vf', 'scale=out_color_matrix=bt709:out_range=tv',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
      '-g', String(result.frames), '-keyint_min', String(result.frames), '-sc_threshold', '0', '-bf', '2',
      '-x264-params', 'ipratio=1.0:pbratio=1.0',
      '-movflags', '+faststart', '-an', partVideo]);
    await run(ffmpeg, ['-y', '-loglevel', 'error', '-i', join(frames, 'frame-0000.png'), '-frames:v', '1',
      '-c:v', 'libwebp', '-quality', '92', '-f', 'webp', partPoster]);
    status(`${id} : vérification de la vidéo…`, { line: !tty });
    await verifyVideo(ffmpeg, partVideo, { frames: result.frames, fps: result.fps });
    // Remplacement : le manifeste disparaît d'abord, de sorte qu'une interruption ne laisse jamais
    // un ancien manifeste désigner une nouvelle vidéo (la variante est alors simplement « absente »).
    await rm(join(dir, 'manifest.json'), { force: true });
    await rename(partVideo, video);
    await rename(partPoster, poster);
    const bytes = (await stat(video)).size;
    const manifest = { ...createManifest({ key, variant: id, scene: variant.scene, preset, width: result.width,
      height: result.height, frames: result.frames, settings: visualSettings(settings), codeHash, contentHash, bytes }), label: variant.label };
    if (!validManifest(manifest)) throw Object.assign(new Error('manifeste invalide.'), { retryable: false });
    await writeFileAtomic(join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
    if (keepFrames) console.log(`\n${id} : images conservées dans ${shown(frames)}`);
    for (const warning of [...new Set(warnings)].slice(0, 5)) console.error(`${id} : avertissement de la page — ${warning}`);
    status(`${id} : ${manifest.frames} images ${manifest.width}×${manifest.height} en ${Math.round((Date.now() - started) / 1000)} s → ${(bytes / 1048576).toFixed(1)} Mio`, { line: true });
  } finally {
    clearInterval(timer);
    browser.off('disconnected', onDisconnect);
    await page.close().catch(() => {});
  }
}

async function cli() {
  try { await main(); }
  catch (error) {
    // Erreur de configuration ou d'environnement : un message en français, sans pile d'appels.
    console.error(`\nÉchec du précalcul : ${formatError(error)}`);
    if (process.env.WINTERLIGHT_BAKE_DEBUG) console.error(error?.stack);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await cli();
