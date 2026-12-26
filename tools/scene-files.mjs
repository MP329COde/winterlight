// Lecture et écriture des fichiers de contenu (scènes, modèles, catalogue de précalcul).
// Toutes les écritures restent confinées au dossier content/ (ou WINTERLIGHT_CONTENT_DIR).
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, extname, join, resolve, sep } from 'node:path';
import {
  ID_PATTERN, MODEL_EXTENSIONS, defaultCatalog, isBaseId, removeVariant, serializeSceneData, upsertVariant,
  validateCatalog, validateSceneData
} from '../src/scene-data.js';
import {
  COMPONENT_DIR, COMPONENT_FAMILIES, isComponentFamily, mergeComponentPresets, serializeComponentModel, validateComponentModel
} from '../src/component-models.js';
import { validateRecipe } from '../src/model-parts.js';
import { recipeTextures } from './textures.mjs';
import { recipeToGlb } from '../src/model-glb.js';
import { BUILTIN_TREE_DEFINITIONS, BUILTIN_TREE_IDS, mergeTreeDefinitions, serializeTreeModel, validateTreeModel } from '../src/tree-model-data.js';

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

// Modèles de sapins : intégrés (src/tree-catalog.json) et personnalisés (content/trees/<id>.json).
async function readTreeFiles(dir) {
  const folder = inside(dir, 'trees');
  if (!existsSync(folder)) return [];
  const names = (await readdir(folder)).filter(name => name.endsWith('.json')).sort();
  return Promise.all(names.map(async name => {
    const id = name.slice(0, -5);
    try { return [id, JSON.parse(await readFile(join(folder, name), 'utf8'))]; }
    catch (error) { return [id, null, error]; }
  }));
}

// Liste fusionnée, comme l'application la charge : chaque entrée porte builtin (id d'un modèle
// intégré) et custom (fichier dans content/trees). Les fichiers invalides sont listés avec leur erreur.
export async function listTrees(dir) {
  const files = await readTreeFiles(dir), invalid = [];
  const valid = files.filter(([id, raw, error]) => {
    if (error) { invalid.push({ id, custom: true, builtin: BUILTIN_TREE_IDS.has(id), error: error.message }); return false; }
    return true;
  });
  const merged = mergeTreeDefinitions(BUILTIN_TREE_DEFINITIONS, valid, {
    onError: (id, error) => invalid.push({ id, custom: true, builtin: BUILTIN_TREE_IDS.has(id), error: error.message, details: error.errors })
  });
  return [...merged.map(({ def, custom }) => ({ ...def, builtin: BUILTIN_TREE_IDS.has(def.id), custom })), ...invalid];
}

export async function saveTree(dir, raw, { id = raw?.id, create = false } = {}) {
  checkId(id);
  if (raw?.id !== undefined && raw.id !== id) throw Object.assign(new Error(`L’id « ${raw.id} » ne correspond pas à l’adresse « ${id} ».`), { status: 400 });
  const text = serializeTreeModel({ ...raw, id }, { expectedId: id });
  const folder = inside(dir, 'trees');
  await mkdir(folder, { recursive: true });
  const path = inside(folder, `${id}.json`);
  if (create && existsSync(path)) throw Object.assign(new Error(`Le modèle de sapin « ${id} » existe déjà.`), { status: 409 });
  await writeAtomic(path, text);
  return { ...validateTreeModel(JSON.parse(text)), builtin: BUILTIN_TREE_IDS.has(id), custom: true };
}

// Supprime un fichier personnalisé ; un modèle intégré remplacé retrouve alors sa version d'origine.
export async function deleteTree(dir, id) {
  const path = inside(dir, 'trees', `${checkId(id)}.json`);
  if (!existsSync(path)) {
    if (BUILTIN_TREE_IDS.has(id)) throw Object.assign(new Error(`« ${id} » est un modèle intégré : seuls les modèles personnalisés se suppriment.`), { status: 400 });
    return false;
  }
  await rm(path);
  return true;
}

// Modèles de composants du décor : intégrés (src/component-models.js) et personnalisés
// (content/components/<famille>/<id>.json), même principe que les sapins.
function checkFamily(family) {
  if (!isComponentFamily(family)) throw Object.assign(new Error(`Famille de composants inconnue : « ${family} ».`), { status: 404 });
  return family;
}

async function readComponentFiles(dir) {
  const root = inside(dir, COMPONENT_DIR);
  if (!existsSync(root)) return [];
  const files = [];
  for (const family of Object.keys(COMPONENT_FAMILIES)) {
    const folder = inside(root, family);
    if (!existsSync(folder)) continue;
    for (const name of (await readdir(folder)).filter(file => file.endsWith('.json')).sort()) {
      const id = name.slice(0, -5);
      try { files.push([family, id, JSON.parse(await readFile(join(folder, name), 'utf8'))]); }
      catch (error) { files.push([family, id, null, error]); }
    }
  }
  return files;
}

// Toutes les familles : libellé, description, schéma des paramètres et presets fusionnés
// (drapeaux builtin/custom) ; les fichiers invalides sont listés dans `invalid` avec leur erreur.
export async function listComponents(dir) {
  const files = await readComponentFiles(dir), invalid = {};
  const report = (family, id, error) => (invalid[family] ??= []).push({ id, custom: true, builtin: Object.hasOwn(COMPONENT_FAMILIES[family].presets, id), error: error.message, details: error.errors });
  const valid = files.filter(([family, id, , error]) => { if (error) { report(family, id, error); return false; } return true; });
  const merged = mergeComponentPresets(valid, { onError: report });
  return Object.fromEntries(Object.entries(COMPONENT_FAMILIES).map(([family, spec]) => [family, {
    label: spec.label, description: spec.description, scenes: spec.scenes, params: spec.params,
    presets: merged[family], invalid: invalid[family] ?? []
  }]));
}

export async function saveComponent(dir, family, raw, { id = raw?.id, create = false } = {}) {
  checkFamily(family); checkId(id);
  if (raw?.id !== undefined && raw.id !== id) throw Object.assign(new Error(`L’id « ${raw.id} » ne correspond pas à l’adresse « ${id} ».`), { status: 400 });
  const text = serializeComponentModel(family, { ...raw, id }, { expectedId: id });
  const folder = inside(dir, COMPONENT_DIR, family);
  await mkdir(folder, { recursive: true });
  const path = inside(folder, `${id}.json`);
  if (create && existsSync(path)) throw Object.assign(new Error(`Le modèle « ${id} » existe déjà dans ${family}.`), { status: 409 });
  await writeAtomic(path, text);
  return { ...validateComponentModel(family, JSON.parse(text)), builtin: Object.hasOwn(COMPONENT_FAMILIES[family].presets, id), custom: true };
}

// Supprime un fichier personnalisé ; un intégré remplacé retrouve alors sa version d'origine.
export async function deleteComponent(dir, family, id) {
  checkFamily(family);
  const path = inside(dir, COMPONENT_DIR, family, `${checkId(id)}.json`);
  if (!existsSync(path)) {
    if (Object.hasOwn(COMPONENT_FAMILIES[family].presets, id)) throw Object.assign(new Error(`« ${id} » est un modèle intégré : seuls les modèles personnalisés se suppriment.`), { status: 400 });
    return false;
  }
  await rm(path);
  return true;
}

// Objets 3D de l'atelier : la recette (content/recipes/<id>.json) reste modifiable, et
// content/models/<id>.glb, que les scènes utilisent, en est régénéré à chaque enregistrement.
export async function listRecipes(dir) {
  const folder = inside(dir, 'recipes');
  if (!existsSync(folder)) return [];
  const result = [];
  for (const name of (await readdir(folder)).filter(file => file.endsWith('.json')).sort()) {
    const id = name.slice(0, -5);
    try {
      const data = validateRecipe(JSON.parse(await readFile(join(folder, name), 'utf8')), { expectedId: id });
      result.push({ id, name: data.name, parts: data.parts.length, model: `content/models/${id}.glb` });
    } catch (error) { result.push({ id, error: error.message }); }
  }
  return result;
}

export async function readRecipe(dir, id) {
  const path = inside(dir, 'recipes', `${checkId(id)}.json`);
  if (!existsSync(path)) return null;
  return validateRecipe(JSON.parse(await readFile(path, 'utf8')), { expectedId: id });
}

// glb : fichier produit ailleurs (Blender) ; sinon il est généré ici, sans dépendance.
export async function saveRecipe(dir, raw, { id = raw?.id, create = false, glb = null } = {}) {
  checkId(id);
  if (raw?.id !== undefined && raw.id !== id) throw Object.assign(new Error(`L’id « ${raw.id} » ne correspond pas à l’adresse « ${id} ».`), { status: 400 });
  const data = validateRecipe({ ...raw, id }, { expectedId: id });
  const folder = inside(dir, 'recipes');
  const path = inside(folder, `${id}.json`);
  const known = existsSync(path);
  if (create && known) throw Object.assign(new Error(`L’objet « ${id} » existe déjà.`), { status: 409 });
  // Un modèle importé du même nom ne doit pas être écrasé en silence.
  if (!known && existsSync(inside(dir, 'models', `${id}.glb`))) {
    throw Object.assign(new Error(`Un modèle importé s’appelle déjà « ${id}.glb » : choisissez un autre identifiant.`), { status: 409 });
  }
  const model = await saveModel(dir, `${id}.glb`, Buffer.from(glb ?? recipeToGlb(data, { textures: await recipeTextures(dir, data) })));
  await mkdir(folder, { recursive: true });
  await writeAtomic(path, `${JSON.stringify(data, null, 2)}\n`);
  return { recipe: data, model };
}

// Scènes et sapins qui citent un fichier de content/models.
export async function modelUses(dir, name) {
  const needle = JSON.stringify(`content/models/${modelFileName(name)}`), uses = [];
  for (const folder of ['scenes', 'trees']) {
    const path = inside(dir, folder);
    if (!existsSync(path)) continue;
    for (const file of (await readdir(path)).filter(item => item.endsWith('.json'))) {
      if ((await readFile(join(path, file), 'utf8')).includes(needle)) uses.push(`${folder}/${file}`);
    }
  }
  return uses;
}

// Supprime un modèle et, le cas échéant, sa recette ; refusé s'il est utilisé (sauf force).
export async function deleteModel(dir, name, { force = false } = {}) {
  const path = modelPath(dir, name), file = modelFileName(name);
  const recipe = inside(dir, 'recipes', `${file.replace(/\.(glb|gltf)$/, '')}.json`);
  if (!existsSync(path)) return false;
  const uses = await modelUses(dir, file);
  if (uses.length && !force) throw Object.assign(new Error(`« ${file} » est utilisé par ${uses.join(', ')} : retirez-le d’abord.`), { status: 409, errors: uses });
  await rm(path);
  if (file.endsWith('.glb')) await rm(recipe, { force: true });
  return true;
}
