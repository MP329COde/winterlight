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
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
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
  'host-rules.js', 'audio.js', 'wallpaper.js', 'photo-player.js', 'photo-store.js', 'performance.js']);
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

// L'index est reconstruit à partir des manifestes présents (après fusion des artefacts CI aussi).
async function writeIndex(out) {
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
  await writeFile(join(out, 'index.json'), `${JSON.stringify({ format: INDEX_FORMAT, entries }, null, 1)}\n`);
  return entries;
}

function run(command, args) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let log = '';
    child.stderr.on('data', chunk => { log = (log + chunk).slice(-4000); });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolvePromise() : reject(new Error(`${command} a échoué (${code}) :\n${log}`)));
  });
}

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

if (jobs.length) {
  const ffmpeg = (await import('ffmpeg-static')).default;
  if (!ffmpeg || !existsSync(ffmpeg)) throw new Error('ffmpeg introuvable : installez les dépendances de développement (ffmpeg-static).');
  const { createServer } = await import('vite');
  const { chromium } = await import('@playwright/test');
  const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, clearScreen: false });
  await server.listen();
  const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
  // Sans GPU (CI), Chromium rend en logiciel avec SwiftShader : plus lent mais identique.
  const browser = await chromium.launch({ args: values.gpu ? ['--enable-gpu', '--ignore-gpu-blocklist']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    for (const { variant, settings, key, dir, contentHash } of jobs) {
      const started = Date.now();
      const frames = join(out, `.frames-${variant.id}`);
      await rm(frames, { recursive: true, force: true });
      await mkdir(frames, { recursive: true });
      const page = await browser.newPage({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 });
      const errors = [];
      page.on('pageerror', error => { errors.push(error.message); console.error(`[${variant.id}]`, error.message); });
      await page.route(`${origin}/__bake`, route => route.fulfill({ contentType: 'text/html',
        body: '<!doctype html><html><body style="margin:0"><canvas style="width:100vw;height:100vh;display:block"></canvas></body></html>' }));
      await page.goto(`${origin}/__bake`);
      await page.exposeFunction('__writeBakeFrame', async (name, base64) => writeFile(join(frames, name), Buffer.from(base64, 'base64')));
      await page.exposeFunction('__bakeProgress', progress => process.stdout.write(`\r${variant.id} : ${Math.round(progress * 100)} %   `));
      const result = await page.evaluate(async ({ settings, preset, width, height, seconds }) => {
        const { Engine } = await import('/src/engine.js');
        const { bakeLoop } = await import('/src/photo-baker.js');
        const { BAKE_PRESETS, photographicSettings } = await import('/src/photo-bake.js');
        if (seconds) BAKE_PRESETS[preset] = { ...BAKE_PRESETS[preset], seconds, overlap: Math.min(BAKE_PRESETS[preset].overlap, Math.round(BAKE_PRESETS[preset].fps * seconds / 2)) };
        const errors = [];
        // Le moteur rend la scène telle quelle (mode temps réel) : c'est cet outil qui précalcule.
        // Sans grain : un bruit différent à chaque image ne s'encode pas (l'encodeur le fige puis le
        // rafraîchit à chaque image clé, d'où un pompage visible). Le lecteur l'ajoute à l'affichage.
        const engine = new Engine(document.querySelector('canvas'), photographicSettings({ ...settings, grain: 0, renderMode: 'realtime' }), message => errors.push(message));
        engine.setRunning(false);
        const toBase64 = blob => new Promise(done => {
          const reader = new FileReader();
          reader.onload = () => done(String(reader.result).split(',')[1]);
          reader.readAsDataURL(blob);
        });
        try {
          const baked = await bakeLoop(engine, preset, { width, height, frameType: 'image/png', onProgress: window.__bakeProgress,
            onFrame: async (index, blob) => window.__writeBakeFrame(`frame-${String(index).padStart(4, '0')}.png`, await toBase64(blob)) });
          return { ...baked, blobs: undefined, errors };
        } finally { engine.dispose(); }
      }, { settings, preset, width: size.width, height: size.height, seconds });
      await page.close();
      if (result.errors.length || errors.length) throw new Error(`${variant.id} : ${[...result.errors, ...errors].join('\n')}`);
      if (result.type !== 'image/png') throw new Error(`${variant.id} : images intermédiaires non PNG (${result.type}).`);

      // H.264 High, yuv420p BT.709, qualité constante élevée (CRF 10), moov en tête pour une lecture
      // immédiate. Une seule image clé par boucle, de même quantification que les images prédites
      // (ipratio/pbratio = 1) : sur une scène fixe, chaque image clé supplémentaire « pompait »
      // (détails et bruit rafraîchis d'un coup, SSIM 0,987 contre 0,9999 entre images voisines).
      // Le lecteur ne recherche jamais ailleurs qu'au début de la boucle.
      process.stdout.write(`\r${variant.id} : encodage vidéo…   `);
      await mkdir(dir, { recursive: true });
      const video = join(dir, 'loop.mp4'), poster = join(dir, 'poster.webp');
      await run(ffmpeg, ['-y', '-loglevel', 'error', '-framerate', String(result.fps), '-i', join(frames, 'frame-%04d.png'),
        '-frames:v', String(result.frames), '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-profile:v', 'high',
        '-pix_fmt', 'yuv420p', '-vf', 'scale=out_color_matrix=bt709:out_range=tv',
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
        '-g', String(result.frames), '-keyint_min', String(result.frames), '-sc_threshold', '0', '-bf', '2',
        '-x264-params', 'ipratio=1.0:pbratio=1.0',
        '-movflags', '+faststart', '-an', `${video}.part.mp4`]);
      await rename(`${video}.part.mp4`, video);
      await run(ffmpeg, ['-y', '-loglevel', 'error', '-i', join(frames, 'frame-0000.png'), '-frames:v', '1',
        '-c:v', 'libwebp', '-quality', '92', poster]);
      if (!values['keep-frames']) await rm(frames, { recursive: true, force: true });
      const bytes = (await stat(video)).size;
      const manifest = { ...createManifest({ key, variant: variant.id, scene: variant.scene, preset, width: result.width,
        height: result.height, frames: result.frames, settings: visualSettings(settings), codeHash, contentHash, bytes }), label: variant.label };
      if (!validManifest(manifest)) throw new Error(`Manifeste invalide pour ${variant.id}`);
      await writeFile(join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
      console.log(`\r${variant.id} : ${manifest.frames} images ${manifest.width}×${manifest.height} en ${Math.round((Date.now() - started) / 1000)} s → ${(bytes / 1048576).toFixed(1)} Mio`);
    }
  } finally {
    await browser.close();
    await server.close();
  }
}
const entries = await writeIndex(out);
console.log(`${entries.length} boucle(s) indexée(s) dans ${relative(root, join(out, 'index.json')) || 'index.json'}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
