// Lecture et écriture des fichiers de contenu (scènes, modèles, catalogue de précalcul).
// Toutes les écritures restent confinées au dossier content/ (ou WINTERLIGHT_CONTENT_DIR).
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, extname, join, resolve, sep } from 'node:path';
import {
  ID_PATTERN, MODEL_EXTENSIONS, defaultCatalog, isBaseId, removeVariant, serializeSceneData, upsertVariant,
  validateCatalog, validateSceneData
} from '../src/scene-data.js';

export const MAX_MODEL_BYTES = 64 * 1024 * 1024;

export function contentDir(root = process.cwd()) {
  return resolve(process.env.WINTERLIGHT_CONTENT_DIR || join(root, 'content'));
}

// Chemin garanti à l'intérieur du dossier de contenu (aucune remontée possible).
function inside(dir, ...parts) {
  const path = resolve(dir, ...parts);
  if (path !== dir && !path.startsWith(dir + sep)) throw Object.assign(new Error('Chemin refusé.'), { status: 400 });
  return path;
}

export function checkId(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) throw Object.assign(new Error(`Identifiant invalide : « ${id} » (minuscules, chiffres et tirets).`), { status: 400 });
  return id;
}

async function writeAtomic(path, content) {
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, content);
  await rename(temporary, path);
}

export async function listScenes(dir) {
  const folder = inside(dir, 'scenes');
  if (!existsSync(folder)) return [];
  const result = [];
  for (const name of (await readdir(folder)).filter(file => file.endsWith('.json')).sort()) {
    const id = name.slice(0, -5);
    try {
      const data = validateSceneData(JSON.parse(await readFile(join(folder, name), 'utf8')), { expectedId: id });
      result.push({ id, base: data.base, label: data.label, overlay: isBaseId(id), elements: data.elements.length });
    } catch (error) { result.push({ id, error: error.message }); }
  }
  return result;
}

export async function readScene(dir, id) {
  const path = inside(dir, 'scenes', `${checkId(id)}.json`);
  if (!existsSync(path)) return null;
  return validateSceneData(JSON.parse(await readFile(path, 'utf8')), { expectedId: id });
}

export async function readCatalog(dir) {
  const path = inside(dir, 'bake-catalog.json');
  if (!existsSync(path)) return defaultCatalog();
  return validateCatalog(JSON.parse(await readFile(path, 'utf8')));
}

async function writeCatalog(dir, catalog) {
  await mkdir(dir, { recursive: true });
  await writeAtomic(inside(dir, 'bake-catalog.json'), `${JSON.stringify(validateCatalog(catalog), null, 2)}\n`);
}

// Enregistre une scène ; un nouveau fond entre dans le catalogue de précalcul.
export async function saveScene(dir, raw, { id = raw?.id, create = false } = {}) {
  checkId(id);
  if (raw?.id !== undefined && raw.id !== id) throw Object.assign(new Error(`L’id « ${raw.id} » ne correspond pas à l’adresse « ${id} ».`), { status: 400 });
  const text = serializeSceneData({ ...raw, id });
  const data = validateSceneData(JSON.parse(text), { expectedId: id });
  const folder = inside(dir, 'scenes');
  await mkdir(folder, { recursive: true });
  const path = inside(folder, `${id}.json`);
  if (create && existsSync(path)) throw Object.assign(new Error(`La scène « ${id} » existe déjà.`), { status: 409 });
  await writeAtomic(path, text);
  if (!isBaseId(id)) await writeCatalog(dir, upsertVariant(await readCatalog(dir), { id, scene: id, label: data.label.fr }));
  return data;
}

export async function deleteScene(dir, id) {
  const path = inside(dir, 'scenes', `${checkId(id)}.json`);
  if (!existsSync(path)) return false;
  await rm(path);
  if (!isBaseId(id)) await writeCatalog(dir, removeVariant(await readCatalog(dir), id));
  return true;
}

export async function listModels(dir) {
  const folder = inside(dir, 'models');
  if (!existsSync(folder)) return [];
  const files = (await readdir(folder)).filter(name => MODEL_EXTENSIONS.includes(extname(name).toLowerCase())).sort();
  return Promise.all(files.map(async name => ({ path: `content/models/${name}`, name, bytes: (await stat(join(folder, name))).size })));
}

// Nom de fichier assaini : minuscules, sans accents ni chemin, extension glTF obligatoire.
export function modelFileName(name) {
  const base = basename(String(name || ''));
  const extension = extname(base).toLowerCase();
  if (!MODEL_EXTENSIONS.includes(extension)) throw Object.assign(new Error('Seuls les fichiers .glb et .gltf sont acceptés.'), { status: 400 });
  const stem = base.slice(0, -extension.length).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60);
  if (!stem) throw Object.assign(new Error('Nom de modèle invalide.'), { status: 400 });
  return `${stem}${extension}`;
}

export async function saveModel(dir, name, bytes) {
  if (!bytes?.length) throw Object.assign(new Error('Fichier vide.'), { status: 400 });
  if (bytes.length > MAX_MODEL_BYTES) throw Object.assign(new Error('Modèle trop lourd (64 Mio au plus).'), { status: 413 });
  const file = modelFileName(name);
  const isGlb = bytes.subarray(0, 4).toString('latin1') === 'glTF';
  if (file.endsWith('.glb') && !isGlb) throw Object.assign(new Error('Ce fichier .glb n’est pas un glTF binaire valide.'), { status: 400 });
  if (file.endsWith('.gltf')) {
    try { if (!JSON.parse(bytes.toString('utf8')).asset) throw new Error(); }
    catch { throw Object.assign(new Error('Ce fichier .gltf n’est pas un JSON glTF valide.'), { status: 400 }); }
  }
  const folder = inside(dir, 'models');
  await mkdir(folder, { recursive: true });
  await writeAtomic(inside(folder, file), bytes);
  return { path: `content/models/${file}`, name: file, bytes: bytes.length };
}

export function modelPath(dir, name) {
  return inside(dir, 'models', modelFileName(name));
}
