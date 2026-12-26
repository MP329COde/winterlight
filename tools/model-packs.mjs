#!/usr/bin/env node
// Bibliothèques de modèles : un choix d'objets 3D, modèles importés, sapins et modèles de décor,
// regroupés sous un nom (content/libraries/<id>.json), exportés en un seul fichier .wlpack
// (chaque fichier vérifié par sha256 à l'import) et partageables en releases GitHub.
//
//   node tools/model-packs.mjs list | export <id> [fichier] | import <fichier> [--overwrite]
//   node tools/model-packs.mjs publish <id> [--repo p/d] | remote | install <tag> [--overwrite]
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ID_PATTERN, validModelPath } from '../src/scene-data.js';
import { COMPONENT_FAMILIES, isComponentFamily, validateComponentModel } from '../src/component-models.js';
import { validateTreeModel } from '../src/tree-model-data.js';
import { validateRecipe } from '../src/model-parts.js';
import { LIMITS, gltfProblems, textProblems } from './library-rules.mjs';
import { ensureRepo, resolveRepo, runGh } from './library.mjs';
import { MAX_MODEL_BYTES, checkId, contentDir, listComponents, listModels, listRecipes, listTrees } from './scene-files.mjs';

export const PACK_FORMAT = 'winterlight-pack';
export const PACK_SUFFIX = '.wlpack';
export const MAX_PACK_BYTES = 200 * 1024 * 1024;
export const ITEM_TYPES = ['recipe', 'model', 'tree', 'component'];
const MARKER = /<!--\s*winterlight-pack\s*([\s\S]*?)-->/;
const fail = (message, status = 400, extra = {}) => Object.assign(new Error(message), { status, ...extra });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// --- Manifeste ----------------------------------------------------------------------

export function validateLibrary(raw) {
  if (!raw || typeof raw !== 'object') throw fail('Bibliothèque : un objet est attendu.');
  if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id) || raw.id.length > 60) throw fail(`Identifiant de bibliothèque invalide : « ${raw.id} ».`);
  const name = typeof raw.name === 'string' ? raw.name : raw.name?.fr;
  if (typeof name !== 'string' || !name.trim()) throw fail('Le nom de la bibliothèque est obligatoire.');
  const problems = [...textProblems('Nom', name, LIMITS.name), ...textProblems('Auteur', raw.author ?? '', LIMITS.author),
    ...textProblems('Description', raw.description ?? '', LIMITS.notes)];
  if (problems.length) throw fail(problems.join(' '));
  if (!Array.isArray(raw.items) || !raw.items.length || raw.items.length > 100) throw fail('Choisissez de 1 à 100 éléments.');
  const seen = new Set();
  const items = raw.items.map(item => {
    const { type, id, family } = item ?? {};
    if (!ITEM_TYPES.includes(type)) throw fail(`Type d’élément inconnu « ${type} » (${ITEM_TYPES.join(', ')}).`);
    if (type === 'model' ? !validModelPath(`content/models/${id}`) : !(typeof id === 'string' && ID_PATTERN.test(id))) throw fail(`Élément ${type} : identifiant invalide « ${id} ».`);
    if (type === 'component' && !isComponentFamily(family)) throw fail(`Famille de décor inconnue « ${family} ».`);
    const key = `${type}/${family ?? ''}/${id}`;
    if (seen.has(key)) return null;
    seen.add(key);
    return type === 'component' ? { type, family, id } : { type, id };
  }).filter(Boolean);
  return { id: raw.id, name: name.trim(), description: String(raw.description ?? '').trim(), author: String(raw.author ?? '').trim(), items };
}

const libraryPath = (dir, id) => join(dir, 'libraries', `${checkId(id)}.json`);

export async function readLibrary(dir, id) {
  const path = libraryPath(dir, id);
  if (!existsSync(path)) throw fail(`Bibliothèque « ${id} » introuvable.`, 404);
  return validateLibrary({ ...JSON.parse(await readFile(path, 'utf8')), id });
}

export async function listLibraries(dir) {
  const folder = join(dir, 'libraries');
  if (!existsSync(folder)) return [];
  const names = (await readdir(folder)).filter(name => name.endsWith('.json')).sort();
  return Promise.all(names.map(async name => {
    const id = name.slice(0, -5);
    try { return await readLibrary(dir, id); } catch (error) { return { id, error: error.message }; }
  }));
}

export async function saveLibrary(dir, raw, { create = false } = {}) {
  const library = validateLibrary(raw);
  const path = libraryPath(dir, library.id);
  if (create && existsSync(path)) throw fail(`La bibliothèque « ${library.id} » existe déjà.`, 409);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(library, null, 2)}\n`);
  return library;
}

export async function deleteLibrary(dir, id) {
  const path = libraryPath(dir, id);
  if (!existsSync(path)) return false;
  await rm(path);
  return true;
}

// Tout ce qui peut entrer dans une bibliothèque (les éléments intégrés à l'application n'ont pas de fichier).
export async function availableItems(dir) {
  const [recipes, models, trees, components] = await Promise.all([listRecipes(dir), listModels(dir), listTrees(dir), listComponents(dir)]);
  const made = new Set(recipes.map(item => `${item.id}.glb`));
  return [
    ...recipes.filter(item => !item.error).map(item => ({ type: 'recipe', id: item.id, label: item.name.fr })),
    ...models.filter(item => !made.has(item.name)).map(item => ({ type: 'model', id: item.name, label: item.name })),
    ...trees.filter(item => item.custom && !item.error).map(item => ({ type: 'tree', id: item.id, label: item.name?.fr ?? item.id })),
    ...Object.entries(components).flatMap(([family, spec]) => spec.presets.filter(preset => preset.custom)
      .map(preset => ({ type: 'component', family, id: preset.id, label: `${COMPONENT_FAMILIES[family].label} : ${preset.name.fr}` })))
  ];
}

// --- Export ------------------------------------------------------------------------

function modelRefs(value, found = new Set()) {
  if (typeof value === 'string') { if (validModelPath(value)) found.add(value.slice('content/models/'.length)); }
  else if (value && typeof value === 'object') Object.values(value).forEach(item => modelRefs(item, found));
  return found;
}

export async function exportPack(dir, id) {
  const library = await readLibrary(dir, id);
  const paths = new Set(), models = new Set();
  for (const item of library.items) {
    if (item.type === 'model') models.add(item.id);
    else if (item.type === 'recipe') { paths.add(`recipes/${item.id}.json`); models.add(`${item.id}.glb`); }
    else paths.add(item.type === 'tree' ? `trees/${item.id}.json` : `components/${item.family}/${item.id}.json`);
  }
  for (const path of [...paths]) {
    if (!existsSync(join(dir, path))) throw fail(`Élément manquant : content/${path}.`, 404);
    modelRefs(JSON.parse(await readFile(join(dir, path), 'utf8'))).forEach(name => models.add(name));
  }
  for (const name of models) {
    paths.add(`models/${name}`);
    if (name.endsWith('.gltf') && existsSync(join(dir, 'models', name))) {
      const json = JSON.parse(await readFile(join(dir, 'models', name), 'utf8'));
      for (const { uri } of [...(json.buffers ?? []), ...(json.images ?? [])]) {
        if (uri && !uri.startsWith('data:') && /^[a-z0-9][a-z0-9._-]{0,80}$/i.test(uri)) paths.add(`models/${uri}`);
      }
    }
  }
  const files = [];
  let total = 0;
  for (const path of [...paths].sort()) {
    const full = join(dir, path);
    if (!existsSync(full)) throw fail(`Fichier manquant : content/${path}.`, 404);
    const bytes = await readFile(full);
    total += bytes.length;
    if (total * 4 / 3 > MAX_PACK_BYTES) throw fail('Bibliothèque trop lourde (200 Mio au plus).', 413);
    files.push({ path, bytes: bytes.length, sha256: hash(bytes), data: bytes.toString('base64') });
  }
  return { format: PACK_FORMAT, version: 1, library, files };
}

// --- Import ------------------------------------------------------------------------

function glbJson(bytes) {
  if (bytes.length < 20 || bytes.subarray(0, 4).toString('latin1') !== 'glTF' || bytes.readUInt32LE(16) !== 0x4e4f534a) throw fail('glTF binaire invalide.');
  return JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
}

// Contrôle d'un fichier selon son emplacement ; lève si le chemin ou le contenu est refusé.
function checkFile(path, bytes) {
  const model = /^models\/([a-z0-9][a-z0-9._-]{0,80})$/i.exec(path);
  if (model && !path.includes('..')) {
    if (bytes.length > MAX_MODEL_BYTES) throw fail(`${path} : trop lourd.`);
    if (/\.(glb|gltf)$/i.test(model[1])) {
      const problems = gltfProblems(path, /\.glb$/i.test(model[1]) ? glbJson(bytes) : JSON.parse(bytes.toString('utf8')));
      if (problems.length) throw fail(problems.join(' '));
    } else if (!/\.(bin|png|jpe?g|webp|ktx2)$/i.test(model[1])) throw fail(`Type de fichier refusé : ${path}.`);
    return;
  }
  const json = () => JSON.parse(bytes.toString('utf8'));
  let match;
  if ((match = /^recipes\/([a-z0-9-]{1,60})\.json$/.exec(path))) validateRecipe(json(), { expectedId: match[1] });
  else if ((match = /^trees\/([a-z0-9-]{1,40})\.json$/.exec(path))) validateTreeModel(json(), { expectedId: match[1] });
  else if ((match = /^components\/([A-Za-z]+)\/([a-z0-9-]{1,40})\.json$/.exec(path)) && isComponentFamily(match[1])) {
    validateComponentModel(match[1], json(), { expectedId: match[2] });
  } else throw fail(`Fichier refusé dans la bibliothèque : ${path}.`);
}

// Vérifie entièrement un paquet, sans rien écrire ; signale ce qui existe déjà avec un autre contenu.
export async function inspectPack(dir, pack) {
  if (pack?.format !== PACK_FORMAT || pack.version !== 1 || !Array.isArray(pack.files)) throw fail('Ce fichier n’est pas une bibliothèque Winterlight (.wlpack).');
  if (!pack.files.length || pack.files.length > 300) throw fail('Bibliothèque vide ou trop grande.');
  const library = validateLibrary(pack.library);
  const files = [], seen = new Set();
  for (const file of pack.files) {
    if (typeof file?.path !== 'string' || typeof file.data !== 'string' || seen.has(file.path)) throw fail('Inventaire de fichiers invalide.');
    seen.add(file.path);
    const bytes = Buffer.from(file.data, 'base64');
    if (hash(bytes) !== file.sha256) throw fail(`Empreinte sha256 incorrecte : ${file.path}.`, 400, { code: 'BAD_SHA256' });
    checkFile(file.path, bytes);
    const target = join(dir, file.path);
    const state = !existsSync(target) ? 'new' : hash(await readFile(target)) === file.sha256 ? 'same' : 'conflict';
    files.push({ path: file.path, bytes, state });
  }
  return { library, files };
}

// Installe ; un fichier différent déjà présent est conservé, sauf overwrite.
export async function importPack(dir, pack, { overwrite = false } = {}) {
  const { library, files } = await inspectPack(dir, pack);
  const written = [], kept = [];
  // Une recette et son .glb vont ensemble : on garde ou on remplace les deux.
  const conflicts = new Set(files.filter(file => file.state === 'conflict').map(file => file.path));
  for (const path of [...conflicts]) {
    const pair = /^recipes\/(.+)\.json$/.exec(path) ?? /^models\/(.+)\.glb$/.exec(path);
    if (pair) { conflicts.add(`recipes/${pair[1]}.json`); conflicts.add(`models/${pair[1]}.glb`); }
  }
  for (const file of files) {
    if (file.state === 'same') continue;
    if (!overwrite && conflicts.has(file.path)) { kept.push(file.path); continue; }
    const target = join(dir, file.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, file.bytes);
    written.push(file.path);
  }
  let id = library.id;
  if (!overwrite && existsSync(libraryPath(dir, id))) {
    const same = JSON.stringify(await readLibrary(dir, id).catch(() => null)) === JSON.stringify(library);
    for (let n = 2; !same && existsSync(libraryPath(dir, id)); n++) id = `${library.id}-${n}`;
  }
  await saveLibrary(dir, { ...library, id });
  return { id, name: library.name, written, kept };
}

// --- Partage GitHub -----------------------------------------------------------------

export async function publishPack(dir, id, { repo, gh, root = projectRoot, date = new Date() } = {}) {
  const pack = await exportPack(dir, id);
  const target = await resolveRepo({ repo, root, gh });
  await ensureRepo(gh, target);
  const folder = await mkdtemp(join(tmpdir(), 'winterlight-pack-'));
  try {
    const archive = join(folder, `${id}${PACK_SUFFIX}`);
    await writeFile(archive, JSON.stringify(pack));
    const meta = { format: 1, id, name: pack.library.name, author: pack.library.author || null, date: date.toISOString(), items: pack.library.items.length };
    const json = JSON.stringify(meta).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
    const notes = `${pack.library.description ? `${pack.library.description}\n\n` : ''}Bibliothèque de modèles Winterlight.\n\n<!-- winterlight-pack\n${json}\n-->\n`;
    const tag = `pack-${id}-${meta.date.slice(0, 16).replace(/[-:]/g, '').replace('T', '-')}`;
    const result = await runGh(gh, ['release', 'create', tag, archive, '--repo', target, '--title', `${meta.name} (modèles)`, '--notes', notes]);
    return { repo: target, tag, url: result.stdout.trim().split('\n').pop() || null };
  } finally { await rm(folder, { recursive: true, force: true }); }
}

export async function remotePacks({ repo, gh, root = projectRoot } = {}) {
  const target = await resolveRepo({ repo, root, gh });
  await ensureRepo(gh, target);
  const releases = JSON.parse((await runGh(gh, ['release', 'list', '--repo', target, '--limit', '100', '--json', 'tagName,isDraft'])).stdout || '[]');
  const items = await Promise.all(releases.filter(r => !r.isDraft && r.tagName.startsWith('pack-')).map(async release => {
    const view = JSON.parse((await runGh(gh, ['release', 'view', release.tagName, '--repo', target, '--json', 'tagName,body,url'])).stdout);
    try {
      const meta = JSON.parse(MARKER.exec(view.body || '')[1]);
      return { tag: view.tagName, url: view.url ?? null, id: meta.id, name: meta.name, author: meta.author, date: meta.date, items: meta.items };
    } catch { return null; }
  }));
  return { repo: target, items: items.filter(Boolean) };
}

export async function installPack(dir, tag, { repo, gh, root = projectRoot, overwrite = false } = {}) {
  if (!/^pack-[a-z0-9-]+$/.test(tag)) throw fail('Étiquette de bibliothèque invalide.');
  const target = await resolveRepo({ repo, root, gh });
  await ensureRepo(gh, target);
  const folder = await mkdtemp(join(tmpdir(), 'winterlight-pack-'));
  try {
    await runGh(gh, ['release', 'download', tag, '--repo', target, '--pattern', `*${PACK_SUFFIX}`, '--dir', folder]);
    const name = (await readdir(folder)).find(file => file.endsWith(PACK_SUFFIX));
    if (!name) throw fail(`La publication « ${tag} » ne contient pas de bibliothèque.`, 404);
    return await importPack(dir, JSON.parse(await readFile(join(folder, name), 'utf8')), { overwrite });
  } finally { await rm(folder, { recursive: true, force: true }); }
}

// --- Ligne de commande ----------------------------------------------------------------

async function main() {
  const { values, positionals: [command, arg, out] } = parseArgs({ allowPositionals: true, options: { repo: { type: 'string' }, overwrite: { type: 'boolean' } } });
  const dir = contentDir(projectRoot);
  const options = { repo: values.repo, overwrite: values.overwrite };
  if (command === 'list') for (const item of await listLibraries(dir)) console.log(`${item.id}\t${item.error ?? `${item.name} (${item.items.length} éléments)`}`);
  else if (command === 'export' && arg) {
    const file = resolve(out ?? `${arg}${PACK_SUFFIX}`);
    await writeFile(file, JSON.stringify(await exportPack(dir, arg)));
    console.log(`Bibliothèque exportée : ${file}`);
  } else if (command === 'import' && arg) {
    const result = await importPack(dir, JSON.parse(await readFile(arg, 'utf8')), options);
    console.log(`« ${result.name} » importée : ${result.written.length} fichier(s) écrit(s), ${result.kept.length} conservé(s).`);
  } else if (command === 'publish' && arg) console.log((await publishPack(dir, arg, options)).url);
  else if (command === 'remote') for (const item of (await remotePacks(options)).items) console.log(`${item.tag}\t${item.name}\t${item.items} éléments`);
  else if (command === 'install' && arg) {
    const result = await installPack(dir, arg, options);
    console.log(`« ${result.name} » installée : ${result.written.length} fichier(s), ${result.kept.length} conservé(s).`);
  } else { console.error('Usage : model-packs.mjs list | export <id> | import <fichier> | publish <id> | remote | install <tag>'); process.exitCode = 1; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(error => { console.error(error.message); process.exitCode = 1; });
