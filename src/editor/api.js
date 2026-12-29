// Appels au serveur de l'éditeur (tools/editor-server.mjs) ou, dans l'application, à l'atelier local.
import { createStudioApi } from '../studio/editor-api.js';
import { isNative } from '../studio/native.js';
const headers = { 'X-Winterlight-Editor': '1' };

async function call(method, path, body, extra = {}, signal) {
  const response = await fetch(path, {
    signal, method, headers: { ...headers, ...(body !== undefined && !(body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}), ...extra },
    body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Erreur ${response.status}`);
    error.status = response.status; error.details = data.details;
    throw error;
  }
  return data;
}

const httpApi = {
  listScenes: () => call('GET', '/__editor/scenes'),
  readScene: id => call('GET', `/__editor/scenes/${id}?optional=1`),
  saveScene: data => call('PUT', `/__editor/scenes/${data.id}`, data),
  createScene: data => call('POST', `/__editor/scenes/${data.id}`, data),
  deleteScene: id => call('DELETE', `/__editor/scenes/${id}`),
  libraryAuth: () => call('GET', '/__editor/library/auth'),
  libraryRules: () => call('GET', '/__editor/library/rules'),
  propose: (id, body) => call('POST', `/__editor/library/propose/${encodeURIComponent(id)}`, body),
  listModels: () => call('GET', '/__editor/models'),
  listVersions: scene => call('GET', `/__editor/versions/${scene}`),
  latestVersions: () => call('GET', '/__editor/versions'),
  addVersion: (scene, entry) => call('POST', `/__editor/versions/${scene}`, entry),
  houseModels: () => call('GET', '/__editor/house/models'),
  saveHouseModel: (id, body) => call('PUT', `/__editor/house/models/${id}`, body),
  deleteHouseModel: id => call('DELETE', `/__editor/house/models/${id}`),
  houseAi: (body, signal) => call('POST', '/__editor/house/ai', body, {}, signal),
  libraryList: () => call('GET', '/__editor/library'),
  libraryInstall: tag => call('POST', `/__editor/library/install/${encodeURIComponent(tag)}`, {}),
  uploadModel: file => call('POST', `/__editor/models?name=${encodeURIComponent(file.name)}`, file, { 'Content-Type': 'application/octet-stream' }),
  catalog: () => call('GET', '/__editor/catalog'),
  // Atelier 3D (objets modifiables), bibliothèques de modèles et Blender (tools/studio-routes.mjs).
  listRecipes: () => call('GET', '/__editor/recipes'),
  readRecipe: id => call('GET', `/__editor/recipes/${encodeURIComponent(id)}`),
  saveRecipe: data => call('PUT', `/__editor/recipes/${data.id}`, data),
  createRecipe: data => call('POST', `/__editor/recipes/${data.id}`, data),
  deleteModel: (name, force = false) => call('DELETE', `/__editor/models/${encodeURIComponent(name)}${force ? '?force=1' : ''}`),
  listLibraries: () => call('GET', '/__editor/libraries'),
  libraryItems: () => call('GET', '/__editor/libraries/items'),
  saveLibrary: data => call('PUT', `/__editor/libraries/${data.id}`, data),
  deleteLibrary: id => call('DELETE', `/__editor/libraries/${id}`),
  exportLibrary: id => call('GET', `/__editor/libraries/${id}/export`),
  checkPack: file => call('POST', '/__editor/libraries/import?check=1', file, { 'Content-Type': 'application/json' }),
  importPack: (file, overwrite = false) => call('POST', `/__editor/libraries/import${overwrite ? '?overwrite=1' : ''}`, file, { 'Content-Type': 'application/json' }),
  publishLibrary: id => call('POST', `/__editor/libraries/${id}/publish`),
  remoteLibraries: () => call('GET', '/__editor/libraries/remote'),
  installLibrary: tag => call('POST', `/__editor/libraries/install?tag=${encodeURIComponent(tag)}`),
  blender: () => call('GET', '/__editor/blender'),
  blenderOpen: model => call('POST', '/__editor/blender/open', { model }),
  blenderInstall: () => call('POST', '/__editor/blender/install'),
  blenderBuild: recipe => call('POST', '/__editor/blender/build', recipe),
  blenderPull: name => call('POST', '/__editor/blender/pull', { name }),
  listTrees: () => call('GET', '/__editor/trees'),
  saveTree: data => call('PUT', `/__editor/trees/${data.id}`, data),
  createTree: data => call('POST', `/__editor/trees/${data.id}`, data),
  deleteTree: id => call('DELETE', `/__editor/trees/${id}`),
  listComponents: () => call('GET', '/__editor/components'),
  saveComponent: (family, data) => call('PUT', `/__editor/components/${family}/${data.id}`, data),
  createComponent: (family, data) => call('POST', `/__editor/components/${family}/${data.id}`, data),
  deleteComponent: (family, id) => call('DELETE', `/__editor/components/${family}/${id}`),
  // Précalcul : la réponse arrive au fil de l'eau ; onText reçoit chaque morceau de journal.
  // signal (AbortController) : annule ; le serveur arrête alors bake.mjs (Chromium, ffmpeg, images).
  async bake(id, onText, { signal } = {}) {
    const response = await fetch(`/__editor/bake/${id}`, { method: 'POST', headers, signal });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `Erreur ${response.status}`);
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let log = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      log += text; onText(text, log);
    }
    return log;
  },
  // « Importer une photo » (tools/import-routes.mjs) : envoi, avancement, fichiers du résultat, annulation.
  importStart: (file, ia = 'non', valider = 'oui', champ = '') => call('POST', `/__editor/import?ia=${ia}&valider=${valider}${champ ? `&champ=${champ}` : ''}&name=${encodeURIComponent(file.name)}`, file, { 'Content-Type': 'application/octet-stream' }),
  importState: (id, depuis = 0) => call('GET', `/__editor/import/${id}?depuis=${depuis}`),
  async importFile(id, name) {
    const response = await fetch(`/__editor/import/${id}/fichier/${encodeURIComponent(name)}`, { headers });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `Erreur ${response.status}`);
    return new File([await response.blob()], name);
  },
  importZone: (id, points) => call('POST', `/__editor/import/${id}/zone`, { points }),
  importFix: (id, mode, request) => call('POST', `/__editor/import/${id}/${mode}`, request),
  importMissing: (id, ids) => call('POST', `/__editor/import/${id}/manquants`, { ids }),
  importFixState: (id, mode) => call('GET', `/__editor/import/${id}/${mode}`),
  async importPhoto(id) {
    const response = await fetch(`/__editor/import/${id}/photo`, { headers });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `Erreur ${response.status}`);
    return response.blob();
  },
  // keepalive : la demande part aussi quand la page se ferme.
  async importCancel(id) {
    const response = await fetch(`/__editor/import/${id}`, { method: 'DELETE', headers, keepalive: true });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `Erreur ${response.status}`);
  },
  // État des boucles du catalogue (à jour / périmée / absente).
  bakeStatus: () => call('GET', '/__editor/bake-status'),
  // File de précalcul planifiée (tools/bake-queue.mjs) ; queueEvents : flux SSE de l'état complet.
  queue: () => call('GET', '/__editor/queue'),
  queueAdd: variant => call('POST', '/__editor/queue', { variant }),
  queueCancel: id => call('POST', `/__editor/queue/${encodeURIComponent(id)}/cancel`),
  queueRunNow: () => call('POST', '/__editor/queue/run-now'),
  queueSettings: patch => call('PUT', '/__editor/queue/settings', patch),
  queueEvents: onState => {
    const source = new EventSource('/__editor/queue/events');
    source.onmessage = event => { try { onState(JSON.parse(event.data)); } catch { /* message illisible ignoré */ } };
    return () => source.close();
  }
};

export const api = isNative() ? createStudioApi() : httpApi;
