// Routes de l'atelier 3D, des bibliothèques de modèles et de la liaison Blender.
// Appelées par editor-server.mjs après son contrôle d'origine (écritures réservées à l'éditeur).
//   GET/PUT/POST/DELETE /__editor/recipes[/:id]     objets 3D (recette + .glb)
//   DELETE /__editor/models/:fichier[?force=1]      modèle (refusé s'il est utilisé)
//   GET /__editor/libraries[/items|/remote]         bibliothèques, contenu disponible, publications
//   PUT/DELETE /__editor/libraries/:id              composition
//   GET /__editor/libraries/:id/export              fichier .wlpack
//   POST /__editor/libraries/import[?overwrite=1&check=1]
//   POST /__editor/libraries/:id/publish            release GitHub
//   POST /__editor/libraries/install?tag=…          installe une publication
//   GET /__editor/blender ; POST /__editor/blender/{open,install,pull,build}
import { MAX_MODEL_BYTES, checkId, deleteModel, listRecipes, modelPath, readRecipe, saveModel, saveRecipe } from './scene-files.mjs';
import { validateRecipe } from '../src/model-parts.js';
import {
  MAX_PACK_BYTES, availableItems, deleteLibrary, exportPack, importPack, inspectPack, installPack, listLibraries, publishPack, remotePacks, saveLibrary
} from './model-packs.mjs';
import { blenderStatus, buildModel, installAddon, openInBlender, pullSelection } from './ai/blender.mjs';
import { readConfig } from './ai/config.mjs';

const MAX_JSON = 2 * 1024 * 1024;

export async function handleStudio(req, res, url, { dir, readBody, send }) {
  const [, , resource, id, action] = url.pathname.split('/').map(part => decodeURIComponent(part));
  const method = req.method;
  const json = async (limit = MAX_JSON) => JSON.parse((await readBody(req, limit)).toString('utf8') || '{}');
  const reply = (status, body) => { send(res, status, body); return true; };

  if (resource === 'recipes') {
    if (!id && method === 'GET') return reply(200, await listRecipes(dir));
    if (!id) return false;
    if (method === 'GET') {
      const recipe = await readRecipe(dir, id);
      return reply(recipe ? 200 : 404, recipe ?? { error: 'Objet introuvable.' });
    }
    if (method === 'PUT' || method === 'POST') return reply(method === 'POST' ? 201 : 200, await saveRecipe(dir, await json(), { id, create: method === 'POST' }));
    if (method === 'DELETE') return reply((await deleteModel(dir, `${checkId(id)}.glb`, { force: url.searchParams.has('force') })) ? 200 : 404, { id });
  }

  if (resource === 'models' && id && method === 'DELETE') {
    return reply((await deleteModel(dir, id, { force: url.searchParams.has('force') })) ? 200 : 404, { id });
  }

  if (resource === 'libraries') {
    if (!id && method === 'GET') return reply(200, await listLibraries(dir));
    if (id === 'items' && method === 'GET') return reply(200, await availableItems(dir));
    if (id === 'remote' && method === 'GET') return reply(200, await remotePacks());
    if (id === 'install' && method === 'POST') {
      return reply(200, await installPack(dir, url.searchParams.get('tag') ?? '', { overwrite: url.searchParams.has('overwrite') }));
    }
    if (id === 'import' && method === 'POST') {
      const pack = await json(MAX_PACK_BYTES);
      if (url.searchParams.has('check')) {
        const { library, files } = await inspectPack(dir, pack);
        return reply(200, { library, files: files.map(({ path, state, bytes }) => ({ path, state, bytes: bytes.length })) });
      }
      return reply(200, await importPack(dir, pack, { overwrite: url.searchParams.has('overwrite') }));
    }
    if (id && action === 'export' && method === 'GET') return reply(200, await exportPack(dir, id));
    if (id && action === 'publish' && method === 'POST') return reply(200, await publishPack(dir, id));
    if (id && !action && (method === 'PUT' || method === 'POST')) return reply(200, await saveLibrary(dir, { ...(await json()), id }, { create: method === 'POST' }));
    if (id && !action && method === 'DELETE') return reply((await deleteLibrary(dir, id)) ? 200 : 404, { id });
  }

  if (resource === 'blender') {
    const { blenderPath } = await readConfig();
    if (!id && method === 'GET') return reply(200, await blenderStatus(blenderPath));
    if (method !== 'POST') return false;
    if (id === 'install') return reply(200, await installAddon({ blenderPath }));
    const body = await json();
    if (id === 'open') {
      const file = modelPath(dir, String(body.model ?? '').replace(/^content\/models\//, ''));
      return reply(200, await openInBlender(file, { blenderPath }));
    }
    // Construction par Blender : arrondis et maillage de Blender, recette conservée.
    if (id === 'build') {
      const recipe = validateRecipe(body);
      const built = await buildModel({ name: recipe.id, parts: recipe.parts }, { blenderPath });
      return reply(200, { ...(await saveRecipe(dir, recipe, { glb: built.bytes })), live: built.live });
    }
    if (id === 'pull') {
      const selection = await pullSelection({ blenderPath });
      if (selection.bytes.length > MAX_MODEL_BYTES) return reply(413, { error: 'Sélection trop lourde (64 Mio au plus).' });
      const name = checkId(String(body.name ?? ''));
      // Ne remplace jamais un fichier existant : suffixe numéroté.
      let file = `${name}.glb`;
      const { existsSync } = await import('node:fs');
      for (let n = 2; existsSync(modelPath(dir, file)); n++) file = `${name}-${n}.glb`;
      return reply(200, { model: await saveModel(dir, file, selection.bytes), objects: selection.objects });
    }
  }
  return false;
}
