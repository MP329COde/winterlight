// L'« API de l'éditeur » sans serveur : mêmes réponses que tools/editor-server.mjs, sur un accès fichiers
// fourni par l'appelant (commandes natives dans l'application, mémoire dans les tests).
//   fs = { list(dir) → [{name, bytes, dir}], read(path) → Uint8Array|null, write(path, Uint8Array), remove(path) → bool }
import {
  ID_PATTERN, MODEL_EXTENSIONS, defaultCatalog, isBaseId, removeVariant, serializeSceneData, upsertVariant,
  validateCatalog, validateSceneData
} from '../scene-data.js';
import {
  COMPONENT_DIR, COMPONENT_FAMILIES, isComponentFamily, mergeComponentPresets, serializeComponentModel, validateComponentModel
} from '../component-models.js';
import { validateRecipe } from '../model-parts.js';
import { recipeToGlb } from '../model-glb.js';
import { BUILTIN_TREE_DEFINITIONS, BUILTIN_TREE_IDS, mergeTreeDefinitions, serializeTreeModel, validateTreeModel } from '../tree-model-data.js';

export const MAX_MODEL_BYTES = 64 * 1024 * 1024;
const encoder = new TextEncoder(), decoder = new TextDecoder();
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

export function checkId(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) throw fail(`Identifiant invalide : « ${id} » (minuscules, chiffres et tirets).`);
  return id;
}

// Nom de fichier assaini : minuscules, sans accents ni chemin, extension glTF obligatoire.
export function modelFileName(name) {
  const base = String(name || '').split(/[\\/]/).pop();
  const dot = base.lastIndexOf('.');
  const extension = dot < 0 ? '' : base.slice(dot).toLowerCase();
  if (!MODEL_EXTENSIONS.includes(extension)) throw fail('Seuls les fichiers .glb et .gltf sont acceptés.');
  const stem = base.slice(0, dot).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60);
  if (!stem) throw fail('Nom de modèle invalide.');
  return `${stem}${extension}`;
}

export function createContentStore(fs) {
  const readText = async path => { const bytes = await fs.read(path); return bytes === null ? null : decoder.decode(bytes); };
  const writeText = (path, text) => fs.write(path, encoder.encode(text));
  const jsonFiles = async dir => (await fs.list(dir)).filter(item => !item.dir && item.name.endsWith('.json')).map(item => item.name.slice(0, -5)).sort();

  async function catalog() {
    const text = await readText('content/bake-catalog.json');
    return text === null ? defaultCatalog() : validateCatalog(JSON.parse(text));
  }
  const writeCatalog = value => writeText('content/bake-catalog.json', `${JSON.stringify(validateCatalog(value), null, 2)}\n`);

  async function readScene(id) {
    const text = await readText(`content/scenes/${checkId(id)}.json`);
    return text === null ? null : validateSceneData(JSON.parse(text), { expectedId: id });
  }
  async function listScenes() {
    const result = [];
    for (const id of await jsonFiles('content/scenes')) {
      try {
        const data = await readScene(id);
        result.push({ id, base: data.base, label: data.label, overlay: isBaseId(id), elements: data.elements.length });
      } catch (error) { result.push({ id, error: error.message }); }
    }
    return result;
  }
  async function saveScene(raw, { create = false } = {}) {
    const id = checkId(raw?.id);
    const text = serializeSceneData(raw);
    const data = validateSceneData(JSON.parse(text), { expectedId: id });
    const path = `content/scenes/${id}.json`;
    if (create && await fs.read(path) !== null) throw fail(`La scène « ${id} » existe déjà.`, 409);
    await writeText(path, text);
    if (!isBaseId(id)) await writeCatalog(upsertVariant(await catalog(), { id, scene: id, label: data.label.fr }));
    return data;
  }
  async function deleteScene(id) {
    const removed = await fs.remove(`content/scenes/${checkId(id)}.json`);
    if (removed && !isBaseId(id)) await writeCatalog(removeVariant(await catalog(), id));
    return { id };
  }

  async function listModels() {
    return (await fs.list('content/models'))
      .filter(item => !item.dir && MODEL_EXTENSIONS.some(ext => item.name.toLowerCase().endsWith(ext)))
      .map(item => ({ path: `content/models/${item.name}`, name: item.name, bytes: item.bytes }));
  }
  async function saveModel(name, bytes) {
    if (!bytes?.length) throw fail('Fichier vide.');
    if (bytes.length > MAX_MODEL_BYTES) throw fail('Modèle trop lourd (64 Mio au plus).', 413);
    const file = modelFileName(name);
    if (file.endsWith('.glb') && decoder.decode(bytes.subarray(0, 4)) !== 'glTF') throw fail('Ce fichier .glb n’est pas un glTF binaire valide.');
    if (file.endsWith('.gltf')) {
      try { if (!JSON.parse(decoder.decode(bytes)).asset) throw new Error(); }
      catch { throw fail('Ce fichier .gltf n’est pas un JSON glTF valide.'); }
    }
    await fs.write(`content/models/${file}`, bytes);
    return { path: `content/models/${file}`, name: file, bytes: bytes.length };
  }

  // Objets 3D de l'atelier : la recette reste modifiable, le .glb qu'utilisent les scènes en est régénéré.
  async function listRecipes() {
    const result = [];
    for (const id of await jsonFiles('content/recipes')) {
      try {
        const data = await readRecipe(id);
        result.push({ id, name: data.name, parts: data.parts.length, model: `content/models/${id}.glb` });
      } catch (error) { result.push({ id, error: error.message }); }
    }
    return result;
  }
  async function readRecipe(id) {
    const text = await readText(`content/recipes/${checkId(id)}.json`);
    return text === null ? null : validateRecipe(JSON.parse(text), { expectedId: id });
  }
  async function saveRecipe(raw, { create = false } = {}) {
    const id = checkId(raw?.id);
    const data = validateRecipe(raw, { expectedId: id });
    const path = `content/recipes/${id}.json`;
    const known = await fs.read(path) !== null;
    if (create && known) throw fail(`L’objet « ${id} » existe déjà.`, 409);
    // Un modèle importé du même nom ne doit pas être écrasé en silence.
    if (!known && await fs.read(`content/models/${id}.glb`) !== null) throw fail(`Un modèle importé s’appelle déjà « ${id}.glb » : choisissez un autre identifiant.`, 409);
    const model = await saveModel(`${id}.glb`, new Uint8Array(recipeToGlb(data)));
    await writeText(path, `${JSON.stringify(data, null, 2)}\n`);
    return { recipe: data, model };
  }
  // Refusé si une scène ou un sapin l'utilise, sauf demande explicite.
  async function deleteModel(name, force = false) {
    const file = modelFileName(name), needle = JSON.stringify(`content/models/${file}`), uses = [];
    for (const folder of ['scenes', 'trees']) {
      for (const id of await jsonFiles(`content/${folder}`)) {
        if ((await readText(`content/${folder}/${id}.json`)).includes(needle)) uses.push(`${folder}/${id}.json`);
      }
    }
    if (uses.length && !force) throw Object.assign(fail(`« ${file} » est utilisé par ${uses.join(', ')} : retirez-le d’abord.`, 409), { details: uses });
    await fs.remove(`content/models/${file}`);
    if (file.endsWith('.glb')) await fs.remove(`content/recipes/${file.slice(0, -4)}.json`);
    return { name: file };
  }

  async function listTrees() {
    const invalid = [], valid = [];
    for (const id of await jsonFiles('content/trees')) {
      try { valid.push([id, JSON.parse(await readText(`content/trees/${id}.json`))]); }
      catch (error) { invalid.push({ id, custom: true, builtin: BUILTIN_TREE_IDS.has(id), error: error.message }); }
    }
    const merged = mergeTreeDefinitions(BUILTIN_TREE_DEFINITIONS, valid, {
      onError: (id, error) => invalid.push({ id, custom: true, builtin: BUILTIN_TREE_IDS.has(id), error: error.message, details: error.errors })
    });
    return [...merged.map(({ def, custom }) => ({ ...def, builtin: BUILTIN_TREE_IDS.has(def.id), custom })), ...invalid];
  }
  async function saveTree(raw, { create = false } = {}) {
    const id = checkId(raw?.id);
    const text = serializeTreeModel(raw, { expectedId: id });
    const path = `content/trees/${id}.json`;
    if (create && await fs.read(path) !== null) throw fail(`Le modèle de sapin « ${id} » existe déjà.`, 409);
    await writeText(path, text);
    return { ...validateTreeModel(JSON.parse(text)), builtin: BUILTIN_TREE_IDS.has(id), custom: true };
  }
  async function deleteTree(id) {
    if (!await fs.remove(`content/trees/${checkId(id)}.json`) && BUILTIN_TREE_IDS.has(id)) {
      throw fail(`« ${id} » est un modèle intégré : seuls les modèles personnalisés se suppriment.`);
    }
    return { id };
  }

  async function componentFiles() {
    const files = [];
    for (const family of Object.keys(COMPONENT_FAMILIES)) {
      for (const id of await jsonFiles(`content/${COMPONENT_DIR}/${family}`)) {
        try { files.push([family, id, JSON.parse(await readText(`content/${COMPONENT_DIR}/${family}/${id}.json`))]); }
        catch (error) { files.push([family, id, null, error]); }
      }
    }
    return files;
  }
  async function listComponents() {
    const files = await componentFiles(), invalid = {};
    const report = (family, id, error) => (invalid[family] ??= []).push({ id, custom: true, builtin: Object.hasOwn(COMPONENT_FAMILIES[family].presets, id), error: error.message, details: error.errors });
    const valid = files.filter(([family, id, , error]) => { if (error) { report(family, id, error); return false; } return true; });
    const merged = mergeComponentPresets(valid, { onError: report });
    return Object.fromEntries(Object.entries(COMPONENT_FAMILIES).map(([family, spec]) => [family, {
      label: spec.label, description: spec.description, scenes: spec.scenes, params: spec.params,
      presets: merged[family], invalid: invalid[family] ?? []
    }]));
  }
  const componentPath = (family, id) => {
    if (!isComponentFamily(family)) throw fail(`Famille de composants inconnue : « ${family} ».`, 404);
    return `content/${COMPONENT_DIR}/${family}/${checkId(id)}.json`;
  };
  async function saveComponent(family, raw, { create = false } = {}) {
    const id = raw?.id, path = componentPath(family, id);
    const text = serializeComponentModel(family, raw, { expectedId: id });
    if (create && await fs.read(path) !== null) throw fail(`Le modèle « ${id} » existe déjà dans ${family}.`, 409);
    await writeText(path, text);
    return { ...validateComponentModel(family, JSON.parse(text)), builtin: Object.hasOwn(COMPONENT_FAMILIES[family].presets, id), custom: true };
  }
  async function deleteComponent(family, id) {
    if (!await fs.remove(componentPath(family, id)) && Object.hasOwn(COMPONENT_FAMILIES[family].presets, id)) {
      throw fail(`« ${id} » est un modèle intégré : seuls les modèles personnalisés se suppriment.`);
    }
    return { family, id };
  }

  return {
    catalog, listScenes, readScene, saveScene, createScene: data => saveScene(data, { create: true }), deleteScene,
    listModels, saveModel, listRecipes, readRecipe, saveRecipe, createRecipe: data => saveRecipe(data, { create: true }), deleteModel, listTrees, saveTree, createTree: data => saveTree(data, { create: true }), deleteTree,
    listComponents, saveComponent, createComponent: (family, data) => saveComponent(family, data, { create: true }), deleteComponent
  };
}
