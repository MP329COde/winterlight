#!/usr/bin/env node
// Bibliothèque partagée de créations, stockée en « releases » GitHub (CLI gh).
// Une création = une scène + ses modèles glTF + ses sapins et composants personnalisés + sa boucle
// précalculée, empaquetées dans <id>.winterlight.tar.gz avec un inventaire winterlight-item.json.
//
//   node tools/library.mjs auth                      état de la connexion GitHub
//   node tools/library.mjs list                      créations publiées
//   node tools/library.mjs publish <scène> [--notes "…"] [--author nom]
//   node tools/library.mjs install <tag> [--overwrite]
//   node tools/library.mjs propose <scène> --license CC-BY-4.0 --accept-rules [--notes "…"]
//       propose la création à la bibliothèque partagée (examinée avant publication, voir
//       docs/regles-bibliotheque.md) ; gestion : proposals | accept <n> | reject <n> | remove <tag>
//   (option --repo propriétaire/dépôt partout ; sinon WINTERLIGHT_LIBRARY_REPO ou .winterlight/library.json)
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { isBaseId, upsertVariant, validateCatalog, validateSceneData, validModelPath } from '../src/scene-data.js';
import { bakeFresh, validManifest } from '../src/photo-bake.js';
import { checkId, contentDir as defaultContentDir, readCatalog, saveScene } from './scene-files.mjs';
import { LICENSES, RULES, RULES_VERSION, checkProposal } from './library-rules.mjs';

export const ITEM_FORMAT = 1;
export const ITEM_FILE = 'winterlight-item.json';
export const ARCHIVE_SUFFIX = '.winterlight.tar.gz';
export const DEFAULT_REPO_NAME = 'winterlight-library';
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MARKER = /<!--\s*winterlight-item\s*([\s\S]*?)-->/;
const COMPONENT_FAMILY = /^[a-z][A-Za-z]{0,30}Model$/;
const COMPONENT_REF = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const fail = (message, status = 500, extra = {}) => Object.assign(new Error(message), { status, ...extra });

// --- Exécution de commandes ---------------------------------------------------------

function exec(command, args, { cwd, env } = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-20000); });
    child.on('error', reject);
    child.on('close', code => resolvePromise({ code, stdout, stderr }));
  });
}

// `gh` est injectable : chemin (« gh », « /opt/bin/gh ») ou tableau [commande, ...arguments préfixes].
function ghCommand(gh = process.env.WINTERLIGHT_GH || 'gh') {
  return Array.isArray(gh) ? gh : [gh];
}

export async function runGh(gh, args, { allowFailure = false } = {}) {
  const [command, ...prefix] = ghCommand(gh);
  let result;
  try { result = await exec(command, [...prefix, ...args], { env: { GH_PROMPT_DISABLED: '1', NO_COLOR: '1', GH_NO_UPDATE_NOTIFIER: '1' } }); }
  catch (error) {
    if (error.code === 'ENOENT') throw fail('GitHub CLI (gh) est introuvable. Installez-le : https://cli.github.com', 503, { code: 'GH_MISSING' });
    throw error;
  }
  if (result.code !== 0 && !allowFailure) {
    const detail = (result.stderr || result.stdout).trim();
    if (/auth login|not logged|authentication/i.test(detail)) throw fail('Non connecté à GitHub : lancez « gh auth login ».', 401, { code: 'GH_AUTH' });
    throw fail(`gh ${args.slice(0, 2).join(' ')} a échoué : ${detail}`, 502);
  }
  return result;
}

async function tar(args, cwd) {
  const result = await exec('tar', args, { cwd, env: { COPYFILE_DISABLE: '1' } });
  if (result.code !== 0) throw fail(`tar a échoué : ${result.stderr.trim()}`);
  return result.stdout;
}

// Empreinte actuelle du rendu : la logique de référence est `tools/bake.mjs --hash`.
// Sans variante : empreinte du code (chaîne). Avec { variant } : { codeHash, contentHash }
// (contentHash null si la variante ne dépend d'aucun fichier de content/).
export async function bakeHash(root = projectRoot, { variant, contentDir } = {}) {
  const args = [join(root, 'tools', 'bake.mjs'), '--hash'];
  if (variant) args.push('--variants', variant);
  if (variant && contentDir) args.push('--content', contentDir);
  const env = variant && contentDir ? { WINTERLIGHT_CONTENT_DIR: resolve(contentDir) } : undefined;
  const result = await exec(process.execPath, args, { cwd: root, env });
  const line = result.stdout.trim().split('\n').pop() ?? '';
  if (!variant) {
    if (result.code !== 0 || !/^[0-9a-f]{8,64}$/.test(line)) throw fail(`Empreinte de rendu indisponible : ${result.stderr.trim()}`);
    return line;
  }
  const [id, codeHash, contentHash] = line.split(' ');
  if (result.code !== 0 || id !== variant || !/^[0-9a-f]{8,64}$/.test(codeHash) || !/^([0-9a-f]{8,64}|-)$/.test(contentHash ?? '')) {
    throw fail(`Empreinte de rendu indisponible : ${result.stderr.trim()}`);
  }
  return { codeHash, contentHash: contentHash === '-' ? null : contentHash };
}

async function sha256(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex');
}

function paths(root, { contentDir, bakedDir } = {}) {
  return { root, content: resolve(contentDir ?? defaultContentDir(root)), baked: resolve(bakedDir ?? join(root, 'baked')) };
}

// --- Empaquetage ----------------------------------------------------------------------

// Chaînes « content/models/… » présentes n'importe où dans un JSON (scène ou modèle de sapin).
function modelRefs(value, found = new Set()) {
  if (typeof value === 'string') { if (validModelPath(value)) found.add(value); }
  else if (Array.isArray(value)) value.forEach(item => modelRefs(item, found));
  else if (value && typeof value === 'object') Object.values(value).forEach(item => modelRefs(item, found));
  return found;
}

// Un .gltf peut référencer des fichiers voisins (buffers, textures) : on les embarque aussi.
async function gltfSiblings(path) {
  try {
    const json = JSON.parse(await readFile(path, 'utf8'));
    return [...(json.buffers || []), ...(json.images || [])].map(item => item?.uri)
      .filter(uri => typeof uri === 'string' && /^[a-z0-9][a-z0-9._-]{0,80}$/i.test(uri));
  } catch { return []; }
}

export async function packItem(root = projectRoot, { scene, author, name, contentDir, bakedDir, outDir, currentHash, date = new Date(), extra = {} } = {}) {
  const dirs = paths(root, { contentDir, bakedDir });
  const id = checkId(scene);
  const scenePath = join(dirs.content, 'scenes', `${id}.json`);
  if (!existsSync(scenePath)) throw fail(`Scène « ${id} » introuvable dans ${dirs.content}/scenes.`, 404);
  const sceneData = validateSceneData(JSON.parse(await readFile(scenePath, 'utf8')), { expectedId: id });
  const catalog = await readCatalog(dirs.content);
  const variant = catalog.variants.find(item => item.id === id) ?? catalog.variants.find(item => item.scene === id);
  if (!variant) throw fail(`Aucune variante de précalcul pour « ${id} » dans content/bake-catalog.json.`, 404);

  // Boucle précalculée : présente, complète et produite par le code de rendu actuel.
  const loopDir = join(dirs.baked, variant.id);
  let manifest = null;
  try { manifest = JSON.parse(await readFile(join(loopDir, 'manifest.json'), 'utf8')); } catch { /* absente */ }
  // currentHash (tests) : chaîne (code seul) ou { codeHash, contentHash }.
  const current = await (currentHash ?? (() => bakeHash(root, { variant: variant.id, contentDir: dirs.content })))();
  const expected = typeof current === 'string' ? { codeHash: current, contentHash: manifest?.contentHash ?? null } : current;
  const complete = manifest && validManifest(manifest) && existsSync(join(loopDir, manifest.video)) &&
    (!manifest.poster || existsSync(join(loopDir, manifest.poster)));
  if (!complete) throw fail(`Précalculez d'abord sur votre ordinateur : aucune boucle précalculée pour « ${variant.id} » (npm run bake -- --variants ${variant.id}).`, 409, { code: 'NOT_BAKED' });
  if (!bakeFresh(manifest, expected)) {
    const what = manifest.codeHash !== expected.codeHash ? `code ${manifest.codeHash ?? 'absente'} ≠ ${expected.codeHash}`
      : `contenu ${manifest.contentHash ?? 'absente'} ≠ ${expected.contentHash ?? 'aucun'}`;
    throw fail(`Précalculez d'abord sur votre ordinateur : la boucle de « ${variant.id} » est périmée (empreinte ${what}).`, 409, { code: 'STALE_BAKE' });
  }

  // Inventaire : chemin dans l'archive → fichier source.
  const files = new Map([[`content/scenes/${id}.json`, scenePath]]);
  const models = modelRefs(sceneData);
  for (const element of sceneData.elements) {
    const tree = element.type === 'tree' ? element.params?.model : null;
    if (typeof tree !== 'string' || !/^[a-z0-9-]{1,40}$/.test(tree)) continue;
    const treePath = join(dirs.content, 'trees', `${tree}.json`);
    if (!existsSync(treePath)) continue; // modèle de sapin intégré à l'application
    files.set(`content/trees/${tree}.json`, treePath);
    modelRefs(JSON.parse(await readFile(treePath, 'utf8')), models);
  }
  // Composants personnalisés (content/components/<famille>/<id>.json) et sapin choisis par les
  // réglages *Model de la scène ou de la variante ; un choix intégré n'a pas de fichier.
  for (const [family, value] of Object.entries({ ...sceneData.settings, ...variant.settings })) {
    if (typeof value !== 'string' || !COMPONENT_REF.test(value)) continue;
    const ref = family === 'treeModel' ? `trees/${value}.json` : COMPONENT_FAMILY.test(family) ? `components/${family}/${value}.json` : null;
    if (!ref || !existsSync(join(dirs.content, ref))) continue;
    files.set(`content/${ref}`, join(dirs.content, ref));
    modelRefs(JSON.parse(await readFile(join(dirs.content, ref), 'utf8')), models);
  }
  for (const ref of models) {
    const file = join(dirs.content, 'models', basename(ref));
    if (!existsSync(file)) throw fail(`Modèle manquant : ${ref}.`, 404);
    files.set(`content/models/${basename(ref)}`, file);
    if (file.endsWith('.gltf')) for (const uri of await gltfSiblings(file)) {
      if (existsSync(join(dirs.content, 'models', uri))) files.set(`content/models/${uri}`, join(dirs.content, 'models', uri));
    }
  }
  for (const file of ['manifest.json', manifest.video, manifest.poster].filter(Boolean)) files.set(`baked/${variant.id}/${file}`, join(loopDir, file));

  const staging = await mkdtemp(join(tmpdir(), 'winterlight-pack-'));
  const list = [];
  for (const [path, source] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
    await mkdir(dirname(join(staging, path)), { recursive: true });
    await cp(source, join(staging, path));
    list.push({ path, bytes: (await stat(source)).size, sha256: await sha256(source) });
  }
  const meta = {
    format: ITEM_FORMAT, id, name: name || sceneData.label?.fr || id, author: author || null, date: date.toISOString(),
    codeHash: manifest.codeHash, contentHash: manifest.contentHash ?? null, visualKey: manifest.key, preset: manifest.preset, width: manifest.width, height: manifest.height,
    variant: { id: variant.id, scene: variant.scene, label: variant.label ?? sceneData.label?.fr, settings: variant.settings ?? {} },
    ...extra,
    files: list
  };
  await writeFile(join(staging, ITEM_FILE), `${JSON.stringify(meta, null, 2)}\n`);
  const out = outDir ?? await mkdtemp(join(tmpdir(), 'winterlight-item-'));
  await mkdir(out, { recursive: true });
  const archive = join(out, `${id}${ARCHIVE_SUFFIX}`);
  await tar(['-czf', archive, ITEM_FILE, ...new Set(list.map(file => file.path.split('/')[0]))], staging);
  await rm(staging, { recursive: true, force: true });
  return { id, meta, archive, bytes: (await stat(archive)).size, sha256: await sha256(archive) };
}

// --- Connexion et dépôt ---------------------------------------------------------------

export async function checkAuth({ gh } = {}) {
  let result;
  try { result = await runGh(gh, ['auth', 'status'], { allowFailure: true }); }
  catch (error) {
    if (error.code === 'GH_MISSING') return { installed: false, authenticated: false, user: null, message: error.message };
    throw error;
  }
  if (result.code !== 0) return { installed: true, authenticated: false, user: null, message: 'Non connecté à GitHub : lancez « gh auth login ».' };
  const user = await ghUser(gh).catch(() => null);
  return { installed: true, authenticated: true, user, message: user ? `Connecté à GitHub en tant que ${user}.` : 'Connecté à GitHub.' };
}

async function ghUser(gh) {
  return (await runGh(gh, ['api', 'user', '--jq', '.login'])).stdout.trim() || null;
}

// Dépôt bibliothèque : argument, puis WINTERLIGHT_LIBRARY_REPO, puis .winterlight/library.json, puis <utilisateur>/winterlight-library.
export async function resolveRepo({ repo, root = projectRoot, gh } = {}) {
  let value = repo || process.env.WINTERLIGHT_LIBRARY_REPO;
  if (!value) {
    try { value = JSON.parse(await readFile(join(root, '.winterlight', 'library.json'), 'utf8')).repo; } catch { /* absent */ }
  }
  if (!value) {
    const user = await ghUser(gh);
    if (!user) throw fail('Utilisateur GitHub inconnu : lancez « gh auth login ».', 401, { code: 'GH_AUTH' });
    value = `${user}/${DEFAULT_REPO_NAME}`;
  }
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(value)) throw fail(`Dépôt invalide : « ${value} » (attendu : propriétaire/nom).`, 400);
  return value;
}

export function createRepoCommand(repo) {
  return `gh repo create ${repo} --public --description "Bibliothèque de créations Winterlight"`;
}

export async function ensureRepo(gh, repo) {
  const result = await runGh(gh, ['repo', 'view', repo, '--json', 'name'], { allowFailure: true });
  if (result.code !== 0) {
    throw fail(`Le dépôt bibliothèque « ${repo} » n'existe pas (ou est inaccessible). Créez-le avec : ${createRepoCommand(repo)}`, 404,
      { code: 'REPO_MISSING', command: createRepoCommand(repo) });
  }
}

// --- Publication et consultation -----------------------------------------------------

export function releaseTag(meta) {
  return `${meta.id}-${meta.date.slice(0, 16).replace(/[-:]/g, '').replace('T', '-')}`;
}

// Métadonnées dans un commentaire HTML des notes : la liste se fait sans rien télécharger.
export function notesWithMeta(notes, meta) {
  const json = JSON.stringify(meta).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  return `${notes ? `${notes.trim()}\n\n` : ''}Création Winterlight « ${meta.name} »${meta.author ? ` par ${meta.author}` : ''}.\n\n<!-- winterlight-item\n${json}\n-->\n`;
}

export function parseReleaseMeta(body) {
  const match = MARKER.exec(body || '');
  if (!match) return null;
  try { const meta = JSON.parse(match[1]); return meta?.format === ITEM_FORMAT ? meta : null; } catch { return null; }
}

export async function publish({ repo, item, notes = '', gh, root = projectRoot } = {}) {
  if (!item?.archive || !item?.meta) throw fail('Création à publier manquante (voir packItem).', 400);
  const target = await resolveRepo({ repo, root, gh });
  await ensureRepo(gh, target);
  const tag = releaseTag(item.meta);
  const result = await runGh(gh, ['release', 'create', tag, item.archive, '--repo', target,
    '--title', `${item.meta.name} (${item.meta.id})`, '--notes', notesWithMeta(notes, item.meta)]);
  return { repo: target, tag, url: result.stdout.trim().split('\n').pop() || null, meta: item.meta };
}

export async function list({ repo, gh, root = projectRoot, limit = 100 } = {}) {
  const target = await resolveRepo({ repo, root, gh });
  await ensureRepo(gh, target);
  const releases = JSON.parse((await runGh(gh, ['release', 'list', '--repo', target, '--limit', String(limit),
    '--json', 'tagName,name,publishedAt,isDraft'])).stdout || '[]');
  const items = await Promise.all(releases.filter(release => !release.isDraft).map(async release => {
    const view = JSON.parse((await runGh(gh, ['release', 'view', release.tagName, '--repo', target,
      '--json', 'tagName,name,body,publishedAt,url,author,assets'])).stdout);
    const meta = parseReleaseMeta(view.body);
    if (!meta) return null;
    const asset = (view.assets || []).find(file => file.name?.endsWith(ARCHIVE_SUFFIX));
    return { tag: view.tagName, title: view.name, url: view.url ?? null, publishedAt: view.publishedAt ?? release.publishedAt,
      publisher: view.author?.login ?? null, bytes: asset?.size ?? null, id: meta.id, name: meta.name, author: meta.author,
      date: meta.date, codeHash: meta.codeHash, variant: meta.variant?.id, files: meta.files?.length ?? 0 };
  }));
  return { repo: target, items: items.filter(Boolean) };
}

// --- Installation ---------------------------------------------------------------------

function allowedPath(path, meta) {
  if (path === `content/scenes/${meta.id}.json`) return true;
  if (/^content\/models\/[a-z0-9][a-z0-9._-]{0,80}$/i.test(path) && !path.includes('..')) return true;
  if (/^content\/trees\/[a-z0-9-]{1,40}\.json$/.test(path)) return true;
  const component = /^content\/components\/([A-Za-z]+)\/([a-z0-9-]+)\.json$/.exec(path);
  if (component && COMPONENT_FAMILY.test(component[1]) && component[1] !== 'treeModel' && COMPONENT_REF.test(component[2])) return true;
  const prefix = `baked/${meta.variant?.id}/`;
  return !!meta.variant && path.startsWith(prefix) && /^[\w.-]+$/.test(path.slice(prefix.length)) && !path.slice(prefix.length).startsWith('..');
}

function validateMeta(meta) {
  if (!meta || meta.format !== ITEM_FORMAT) throw fail('Création au format inconnu.', 400);
  checkId(meta.id);
  const kind = meta.kind ?? 'scene';
  if (!['scene', 'tree', 'component'].includes(kind)) throw fail(`Type de création inconnu : ${kind}.`, 400);
  if (kind === 'component' && !COMPONENT_FAMILY.test(meta.family ?? '')) throw fail('Famille de décor invalide.', 400);
  if ((meta.variant || kind === 'scene') && (typeof meta.variant?.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(meta.variant.id))) throw fail('Variante de précalcul invalide.', 400);
  if (!Array.isArray(meta.files) || !meta.files.length) throw fail('Inventaire de fichiers vide.', 400);
  for (const file of meta.files) {
    if (typeof file?.path !== 'string' || !allowedPath(file.path, meta) || !/^[0-9a-f]{64}$/.test(file.sha256)) throw fail(`Fichier refusé dans l'archive : ${file?.path}`, 400);
  }
  const main = kind === 'tree' ? `content/trees/${meta.id}.json` : kind === 'component' ? `content/components/${meta.family}/${meta.id}.json` : `content/scenes/${meta.id}.json`;
  if (!meta.files.some(file => file.path === main)) throw fail(kind === 'scene' ? 'Scène absente de l’archive.' : 'Contenu principal absent de l’archive.', 400);
  return meta;
}

// Extraction prudente : seuls fichiers et dossiers ordinaires, sans chemin absolu ni remontée.
async function extract(archive, into) {
  const listing = await tar(['-tvzf', archive], dirname(archive));
  const names = await tar(['-tzf', archive], dirname(archive));
  for (const line of listing.split('\n').filter(Boolean)) {
    if (!/^[-d]/.test(line)) throw fail('Archive refusée : lien ou fichier spécial.', 400);
  }
  for (const name of names.split('\n').filter(Boolean)) {
    const clean = name.replace(/^\.\//, '');
    if (clean.startsWith('/') || /^[A-Za-z]:/.test(clean) || clean.split(/[\\/]/).includes('..')) throw fail(`Archive refusée : chemin « ${name} ».`, 400);
  }
  await tar(['-xzf', archive, '-C', into], dirname(archive));
}

// Télécharge l'archive d'une publication, l'extrait prudemment et vérifie chaque fichier (sha256).
async function fetchVerified({ gh, repo, tag, work, archiveSha256 = null }) {
  const download = join(work, 'download');
  const unpacked = join(work, 'item');
  await mkdir(download, { recursive: true }); await mkdir(unpacked, { recursive: true });
  await runGh(gh, ['release', 'download', tag, '--repo', repo, '--pattern', `*${ARCHIVE_SUFFIX}`, '--dir', download]);
  const archives = (await readdir(download)).filter(name => name.endsWith(ARCHIVE_SUFFIX));
  if (archives.length !== 1) throw fail(`La publication « ${tag} » ne contient pas d'archive Winterlight.`, 404);
  const archive = join(download, archives[0]);
  if (archiveSha256 && await sha256(archive) !== archiveSha256) throw fail('L’archive a changé depuis la proposition : empreinte différente.', 400, { code: 'BAD_SHA256' });
  const meta = await verifyArchive(archive, unpacked);
  return { meta, unpacked, archive, bytes: (await stat(archive)).size };
}

// Extrait prudemment une archive et vérifie son inventaire, fichier par fichier.
export async function verifyArchive(archive, unpacked) {
  await extract(resolve(archive), resolve(unpacked));
  const meta = validateMeta(JSON.parse(await readFile(join(unpacked, ITEM_FILE), 'utf8')));
  // Intégrité : chaque fichier est un fichier ordinaire dont l'empreinte correspond à l'inventaire.
  for (const file of meta.files) {
    const path = join(unpacked, file.path);
    const info = await lstat(path).catch(() => null);
    if (!info?.isFile()) throw fail(`Fichier manquant dans l'archive : ${file.path}`, 400);
    if (await sha256(path) !== file.sha256) throw fail(`Empreinte sha256 incorrecte : ${file.path}`, 400, { code: 'BAD_SHA256' });
  }
  return meta;
}

// Fichiers d'une création pour les règles (glTF lus pour repérer les ressources externes).
async function ruleFiles(meta, base) {
  return Promise.all(meta.files.map(async file => {
    const entry = { path: file.path, bytes: file.bytes ?? (await stat(join(base(file.path)))).size };
    if (file.path.endsWith('.gltf')) { try { entry.gltf = JSON.parse(await readFile(base(file.path), 'utf8')); } catch { entry.gltf = { extensionsUsed: ['illisible'] }; } }
    return entry;
  }));
}

// --- Bibliothèque partagée : propositions examinées avant publication -------------------
// Une personne propose : sa création est publiée dans SA bibliothèque, puis un ticket est ouvert
// dans le dépôt partagé avec l'empreinte de l'archive. La personne qui gère le dépôt partagé
// examine, accepte (copie vérifiée dans le dépôt partagé) ou refuse. Rien n'est publié sans elle.
export const DEFAULT_SHARED_REPO = 'MP329COde/winterlight-library';
const PROPOSAL = /<!--\s*winterlight-proposal\s*([\s\S]*?)-->/;

export async function resolveShared({ shared, root = projectRoot } = {}) {
  let value = shared || process.env.WINTERLIGHT_SHARED_LIBRARY;
  if (!value) { try { value = JSON.parse(await readFile(join(root, '.winterlight', 'library.json'), 'utf8')).shared; } catch { /* absent */ } }
  value ||= DEFAULT_SHARED_REPO;
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(value)) throw fail(`Dépôt partagé invalide : « ${value} ».`, 400);
  return value;
}

export function parseProposal(body) {
  const match = PROPOSAL.exec(body || '');
  if (!match) return null;
  try {
    const data = JSON.parse(match[1]);
    if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(data?.repo) || !/^[A-Za-z0-9._-]{1,120}$/.test(data?.tag) || !/^[0-9a-f]{64}$/.test(data?.sha256)) return null;
    return data;
  } catch { return null; }
}

export async function propose({ scene, notes = '', license, accept, author, repo, shared, gh, root = projectRoot, contentDir, bakedDir, currentHash } = {}) {
  if (accept !== RULES_VERSION) throw fail('Acceptez d’abord les règles de la bibliothèque.', 400, { code: 'RULES', rules: RULES, rulesVersion: RULES_VERSION });
  if (!LICENSES[license]) throw fail(`Licence à choisir : ${Object.keys(LICENSES).join(' ou ')}.`, 400, { code: 'LICENSE' });
  const target = await resolveShared({ shared, root });
  const proposer = await ghUser(gh);
  const item = await packItem(root, { scene, author: author || proposer, contentDir, bakedDir, currentHash,
    extra: { license, rulesVersion: RULES_VERSION, notes: String(notes).slice(0, 4000), proposer } });
  try {
    const dirs = paths(root, { contentDir, bakedDir });
    const local = path => path.startsWith('baked/') ? join(dirs.baked, path.slice(6)) : join(dirs.content, path.slice(8));
    const verdict = checkProposal(item.meta, await ruleFiles(item.meta, local), item.bytes);
    if (!verdict.ok) throw fail(`Proposition refusée par les règles :\n- ${verdict.errors.join('\n- ')}`, 422, { code: 'RULES_FAILED', errors: verdict.errors });
    await runGh(gh, ['repo', 'view', target, '--json', 'name']).catch(() => { throw fail(`Bibliothèque partagée « ${target} » inaccessible.`, 404, { code: 'SHARED_MISSING' }); });
    const own = await publish({ repo, item, notes, gh, root });
    const data = { repo: own.repo, tag: own.tag, sha256: item.sha256, id: item.meta.id, name: item.meta.name, author: item.meta.author,
      license, rulesVersion: RULES_VERSION, proposer };
    const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
    const body = [`Proposition de « ${item.meta.name} » (${item.meta.id}) par ${item.meta.author ?? proposer}.`, '',
      `Licence : ${license} — ${LICENSES[license]}`, `Règles acceptées : version ${RULES_VERSION}`, `Archive : ${own.url ?? `${own.repo}@${own.tag}`}`, '',
      notes ? `> ${String(notes).slice(0, 2000).replace(/\n/g, '\n> ')}` : '', '', '**À vérifier avant d’accepter :**', ...verdict.review.map(line => `- [ ] ${line}`), '',
      `<!-- winterlight-proposal\n${json}\n-->`].join('\n');
    const issue = await runGh(gh, ['issue', 'create', '--repo', target, '--title', `Proposition : ${item.meta.name} (${item.meta.id})`, '--body', body]);
    return { shared: target, issue: issue.stdout.trim().split('\n').pop() || null, release: own, review: verdict.review };
  } finally { await rm(dirname(item.archive), { recursive: true, force: true }); }
}

export async function proposals({ shared, gh, root = projectRoot } = {}) {
  const target = await resolveShared({ shared, root });
  const issues = JSON.parse((await runGh(gh, ['issue', 'list', '--repo', target, '--state', 'open', '--limit', '100',
    '--json', 'number,title,body,author,createdAt,url'])).stdout || '[]');
  return { shared: target, items: issues.map(issue => ({ number: issue.number, title: issue.title, url: issue.url, createdAt: issue.createdAt,
    from: issue.author?.login ?? null, proposal: parseProposal(issue.body) })).filter(item => item.proposal) };
}

// Acceptation : l'archive proposée est re-téléchargée, comparée à l'empreinte du ticket, vérifiée
// fichier par fichier, soumise de nouveau aux règles, puis publiée telle quelle dans le dépôt partagé.
export async function acceptProposal({ number, shared, gh, root = projectRoot } = {}) {
  const target = await resolveShared({ shared, root });
  const issue = JSON.parse((await runGh(gh, ['issue', 'view', String(number), '--repo', target, '--json', 'number,body,state,author'])).stdout);
  if (issue.state !== 'OPEN') throw fail(`Le ticket ${number} n'est plus ouvert.`, 409);
  const proposal = parseProposal(issue.body);
  if (!proposal) throw fail(`Le ticket ${number} n'est pas une proposition Winterlight.`, 400);
  const work = await mkdtemp(join(tmpdir(), 'winterlight-review-'));
  try {
    const { meta, unpacked, archive, bytes } = await fetchVerified({ gh, repo: proposal.repo, tag: proposal.tag, work, archiveSha256: proposal.sha256 });
    const verdict = checkProposal(meta, await ruleFiles(meta, path => join(unpacked, path)), bytes);
    if (!verdict.ok) throw fail(`La proposition ne respecte pas les règles :\n- ${verdict.errors.join('\n- ')}`, 422, { code: 'RULES_FAILED', errors: verdict.errors });
    const result = await runGh(gh, ['release', 'create', releaseTag(meta), archive, '--repo', target, '--title', `${meta.name} (${meta.id})`,
      '--notes', notesWithMeta(`Licence ${meta.license}. Proposée par ${meta.proposer ?? issue.author?.login ?? 'inconnu'} (ticket #${number}).`, meta)]);
    await runGh(gh, ['issue', 'close', String(number), '--repo', target, '--comment', `Acceptée et publiée : ${result.stdout.trim().split('\n').pop()}`]);
    return { shared: target, tag: releaseTag(meta), url: result.stdout.trim().split('\n').pop() || null, meta };
  } finally { await rm(work, { recursive: true, force: true }); }
}

export async function rejectProposal({ number, reason = '', shared, gh, root = projectRoot } = {}) {
  const target = await resolveShared({ shared, root });
  await runGh(gh, ['issue', 'close', String(number), '--repo', target, '--reason', 'not planned',
    '--comment', `Proposition refusée${reason ? ` : ${String(reason).slice(0, 1000)}` : '.'} Merci pour votre création.`]);
  return { shared: target, number };
}

// Retrait d'une création publiée (réclamation, erreur) : la publication et son archive sont supprimées.
export async function removeShared({ tag, shared, gh, root = projectRoot } = {}) {
  if (typeof tag !== 'string' || !/^[A-Za-z0-9._-]{1,120}$/.test(tag)) throw fail(`Étiquette invalide : « ${tag} ».`, 400);
  const target = await resolveShared({ shared, root });
  await runGh(gh, ['release', 'delete', tag, '--repo', target, '--yes', '--cleanup-tag']);
  return { shared: target, tag };
}

export async function install({ repo, tag, overwrite = false, gh, root = projectRoot, contentDir, bakedDir, reindex } = {}) {
  if (typeof tag !== 'string' || !/^[A-Za-z0-9._-]{1,120}$/.test(tag)) throw fail(`Étiquette invalide : « ${tag} ».`, 400);
  const dirs = paths(root, { contentDir, bakedDir });
  const target = await resolveRepo({ repo, root, gh });
  await ensureRepo(gh, target);
  const work = await mkdtemp(join(tmpdir(), 'winterlight-install-'));
  try {
    const { meta, unpacked } = await fetchVerified({ gh, repo: target, tag, work });
    if ((meta.kind ?? 'scene') !== 'scene' || !meta.files.some(file => file.path === `baked/${meta.variant.id}/manifest.json`)) {
      throw fail('Cette création (modèle seul ou scène sans boucle) s’installe depuis la Bibliothèque de l’application.', 409, { code: 'APP_ONLY' });
    }
    const sceneData = validateSceneData(JSON.parse(await readFile(join(unpacked, 'content/scenes', `${meta.id}.json`), 'utf8')), { expectedId: meta.id });
    const manifest = JSON.parse(await readFile(join(unpacked, 'baked', meta.variant.id, 'manifest.json'), 'utf8'));
    if (!validManifest(manifest)) throw fail('Manifeste de boucle invalide.', 400);

    const destination = path => path.startsWith('baked/') ? join(dirs.baked, path.slice(6)) : join(dirs.content, path.slice(8));
    const conflicts = [];
    if (existsSync(join(dirs.content, 'scenes', `${meta.id}.json`))) conflicts.push(`content/scenes/${meta.id}.json`);
    if (existsSync(join(dirs.baked, meta.variant.id, 'manifest.json'))) conflicts.push(`baked/${meta.variant.id}/`);
    for (const file of meta.files.filter(item => /^content\/(models|trees|components)\//.test(item.path))) {
      const path = destination(file.path);
      if (existsSync(path) && await sha256(path) !== file.sha256) conflicts.push(file.path);
    }
    if (conflicts.length && !overwrite) {
      throw fail(`Déjà présent localement : ${conflicts.join(', ')}. Relancez avec l'option overwrite pour remplacer.`, 409, { code: 'CONFLICT', conflicts });
    }

    for (const file of meta.files.filter(item => /^content\/(models|trees|components)\//.test(item.path))) {
      const path = destination(file.path);
      if (!path.startsWith(dirs.content + sep)) throw fail('Chemin refusé.', 400);
      await mkdir(dirname(path), { recursive: true });
      await cp(join(unpacked, file.path), `${path}.${process.pid}.tmp`);
      await rename(`${path}.${process.pid}.tmp`, path);
    }
    // Boucle : remplacée d'un bloc (pas de mélange avec une ancienne vidéo).
    const loop = join(dirs.baked, meta.variant.id);
    const staged = join(dirs.baked, `.${meta.variant.id}.${process.pid}.tmp`);
    await rm(staged, { recursive: true, force: true });
    await mkdir(staged, { recursive: true });
    for (const file of meta.files.filter(item => item.path.startsWith('baked/'))) await cp(join(unpacked, file.path), join(staged, basename(file.path)));
    await rm(loop, { recursive: true, force: true });
    await rename(staged, loop);
    // Scène (validée) puis catalogue : la variante garde ses réglages de précalcul.
    await saveScene(dirs.content, sceneData, { id: meta.id });
    if (!isBaseId(meta.id) && meta.variant.scene === meta.id) {
      const catalog = upsertVariant(await readCatalog(dirs.content), { id: meta.variant.id, scene: meta.id,
        settings: meta.variant.settings && typeof meta.variant.settings === 'object' ? meta.variant.settings : {}, label: meta.variant.label ?? sceneData.label.fr });
      await writeFile(join(dirs.content, 'bake-catalog.json'), `${JSON.stringify(validateCatalog(catalog), null, 2)}\n`);
    }
    if (reindex !== false) await (reindex ?? (() => reindexBaked(root, dirs.baked)))();
    return { repo: target, tag, id: meta.id, name: meta.name, author: meta.author, variant: meta.variant.id, files: meta.files.length, replaced: conflicts };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

// Index des boucles reconstruit par la logique de référence (tools/bake.mjs --reindex).
async function reindexBaked(root, bakedDir) {
  const result = await exec(process.execPath, [join(root, 'tools', 'bake.mjs'), '--reindex', '--out', bakedDir], { cwd: root });
  if (result.code !== 0) throw fail(`Réindexation des boucles impossible : ${result.stderr.trim()}`);
}

// --- Routes de l'éditeur ----------------------------------------------------------------
//   GET  /__editor/library                 créations publiées (?repo=propriétaire/dépôt)
//   GET  /__editor/library/auth            état de la connexion gh
//   POST /__editor/library/publish/:scene  { notes?, author?, repo? }
//   POST /__editor/library/install/:tag    { overwrite?, repo? }

// Même règle que tools/editor-server.mjs : écritures avec en-tête de l'éditeur et origine locale.
function trusted(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  if (req.headers['x-winterlight-editor'] !== '1') return false;
  const origin = req.headers.origin;
  return !origin || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin);
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJson(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw fail('Requête trop volumineuse.', 413);
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  try { const body = JSON.parse(text); return body && typeof body === 'object' ? body : {}; }
  catch { throw fail('Corps JSON invalide.', 400); }
}

export function createLibraryMiddleware(options = {}) {
  const base = { root: projectRoot, ...options };
  let busy = false;
  return async function libraryMiddleware(req, res, next) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/__editor/library' && !url.pathname.startsWith('/__editor/library/')) { next(); return; }
    try {
      if (!trusted(req)) { send(res, 403, { error: 'Requête refusée.' }); return; }
      const [action, arg] = url.pathname.slice('/__editor/library'.length).split('/').filter(Boolean).map(decodeURIComponent);
      if (!action && req.method === 'GET') { send(res, 200, await list({ ...base, repo: url.searchParams.get('repo') || base.repo })); return; }
      if (action === 'auth' && req.method === 'GET') { send(res, 200, await checkAuth(base)); return; }
      if (action === 'rules' && req.method === 'GET') { send(res, 200, { version: RULES_VERSION, rules: RULES, licenses: LICENSES, shared: await resolveShared(base) }); return; }
      if (action === 'propose' && arg && req.method === 'POST') {
        if (busy) { send(res, 409, { error: 'Une opération de bibliothèque est déjà en cours.' }); return; }
        busy = true;
        try {
          const body = await readJson(req);
          send(res, 201, await propose({ ...base, scene: arg, notes: typeof body.notes === 'string' ? body.notes.slice(0, 4000) : '',
            license: body.license, accept: body.accept, author: typeof body.author === 'string' ? body.author.trim().slice(0, 80) : undefined }));
        } finally { busy = false; }
        return;
      }
      if ((action === 'publish' || action === 'install') && arg && req.method === 'POST') {
        if (busy) { send(res, 409, { error: 'Une opération de bibliothèque est déjà en cours.' }); return; }
        busy = true;
        try {
          const body = await readJson(req);
          const repo = typeof body.repo === 'string' && body.repo ? body.repo : base.repo;
          if (action === 'publish') {
            const author = typeof body.author === 'string' && body.author.trim() ? body.author.trim().slice(0, 80) : await ghUser(base.gh).catch(() => null);
            const item = await packItem(base.root, { ...base, scene: arg, author });
            try { send(res, 201, await publish({ ...base, repo, item, notes: typeof body.notes === 'string' ? body.notes.slice(0, 4000) : '' })); }
            finally { await rm(dirname(item.archive), { recursive: true, force: true }); }
          } else {
            send(res, 200, await install({ ...base, repo, tag: arg, overwrite: body.overwrite === true }));
          }
        } finally { busy = false; }
        return;
      }
      send(res, 404, { error: 'Ressource inconnue.' });
    } catch (error) {
      send(res, error.status || (error.name === 'SceneDataError' ? 400 : 500),
        { error: error.message, code: error.code, command: error.command, conflicts: error.conflicts, details: error.errors });
    }
  };
}

// --- Ligne de commande ------------------------------------------------------------------

async function main(argv) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
    repo: { type: 'string' }, notes: { type: 'string', default: '' }, author: { type: 'string' },
    overwrite: { type: 'boolean', default: false }, shared: { type: 'string' }, license: { type: 'string' },
    'accept-rules': { type: 'boolean', default: false }, reason: { type: 'string', default: '' }
  } });
  const [command, target] = positionals;
  if (command === 'auth') {
    const state = await checkAuth();
    console.log(state.message);
    return state.authenticated ? 0 : 1;
  }
  if (command === 'list') {
    const { repo, items } = await list({ repo: values.repo });
    console.log(`${items.length} création(s) dans ${repo}`);
    for (const item of items) console.log(`  ${item.tag}  ${item.name}${item.author ? ` — ${item.author}` : ''}  (${item.date.slice(0, 10)})`);
    return 0;
  }
  if (command === 'publish' && target) {
    const author = values.author || await ghUser().catch(() => null);
    const item = await packItem(projectRoot, { scene: target, author });
    console.log(`Archive : ${item.archive} (${(item.bytes / 1048576).toFixed(1)} Mio, ${item.meta.files.length} fichiers)`);
    try {
      const result = await publish({ repo: values.repo, item, notes: values.notes });
      console.log(`Publié dans ${result.repo} : ${result.tag}${result.url ? `\n${result.url}` : ''}`);
    } finally { await rm(dirname(item.archive), { recursive: true, force: true }); }
    return 0;
  }
  if (command === 'install' && target) {
    const result = await install({ repo: values.repo, tag: target, overwrite: values.overwrite });
    console.log(`Installé : « ${result.name} » (${result.id}), ${result.files} fichier(s)${result.replaced.length ? `, remplacés : ${result.replaced.join(', ')}` : ''}.`);
    return 0;
  }
  if (command === 'rules') {
    console.log(`Règles de la bibliothèque partagée (version ${RULES_VERSION}) :`);
    RULES.forEach((rule, i) => console.log(`  ${i + 1}. ${rule}`));
    console.log(`Licences : ${Object.entries(LICENSES).map(([id, text]) => `${id} (${text})`).join(' ; ')}`);
    return 0;
  }
  if (command === 'propose' && target) {
    const result = await propose({ scene: target, notes: values.notes, license: values.license, author: values.author, repo: values.repo,
      shared: values.shared, accept: values['accept-rules'] ? RULES_VERSION : null });
    console.log(`Proposée à ${result.shared} : ${result.issue ?? 'ticket créé'}\nElle sera publiée après examen.`);
    return 0;
  }
  if (command === 'proposals') {
    const { shared, items } = await proposals({ shared: values.shared });
    console.log(`${items.length} proposition(s) en attente dans ${shared}`);
    for (const item of items) console.log(`  #${item.number}  ${item.proposal.name} (${item.proposal.id}) — ${item.proposal.author ?? item.from}, ${item.proposal.license}  ${item.url}`);
    return 0;
  }
  if (command === 'accept' && target) {
    const result = await acceptProposal({ number: Number(target), shared: values.shared });
    console.log(`Publiée dans ${result.shared} : ${result.tag}${result.url ? `\n${result.url}` : ''}`);
    return 0;
  }
  if (command === 'reject' && target) {
    await rejectProposal({ number: Number(target), reason: values.reason, shared: values.shared });
    console.log(`Proposition #${target} refusée.`);
    return 0;
  }
  if (command === 'remove' && target) {
    const result = await removeShared({ tag: target, shared: values.shared });
    console.log(`Retirée de ${result.shared} : ${result.tag}`);
    return 0;
  }
  console.error(['Usage : node tools/library.mjs <commande>',
    '  auth | list | publish <scène> [--notes …] | install <tag> [--overwrite]  [--repo propriétaire/dépôt]',
    '  rules                                         règles de la bibliothèque partagée',
    '  propose <scène> --license CC-BY-4.0|CC0-1.0 --accept-rules [--notes …]',
    '  proposals | accept <n° de ticket> | reject <n°> [--reason …] | remove <tag>   (gestion du dépôt partagé)',
    '  [--shared propriétaire/dépôt]  (sinon WINTERLIGHT_SHARED_LIBRARY, .winterlight/library.json › shared, ou ' + DEFAULT_SHARED_REPO + ')'].join('\n'));
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
