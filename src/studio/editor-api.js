// L'API de l'éditeur dans l'application : même forme que les appels HTTP de src/editor/api.js, sur l'atelier.
import { registerLibraryModel } from '../scene-overlay.js';
import { customScenes, sceneData } from '../scene-registry.js';
import { loadInstalledLibrary } from '../library-runtime.js';
import { assetUrls, store } from './native.js';

/** Signale à la fenêtre principale que les créations ont changé (elle se recharge en reprenant le focus). */
export const CHANGED_KEY = 'winterlight.studio.changed';
export const markChanged = () => { try { localStorage.setItem(CHANGED_KEY, String(Date.now())); } catch { /* ignoré */ } };

const developerOnly = async () => { throw new Error('Disponible dans la version développeur de l’éditeur (npm run editor).'); };
const register = async result => { registerLibraryModel(result.model.path, (await assetUrls())(result.model.path)); return result; };

// Maisons enregistrées comme modèles : gardées sur cet appareil.
const HOUSES_KEY = 'winterlight.studio.houses';
const readHouses = () => { try { return JSON.parse(localStorage.getItem(HOUSES_KEY)) ?? []; } catch { return []; } };
const writeHouses = list => localStorage.setItem(HOUSES_KEY, JSON.stringify(list));

export function createStudioApi() {
  const written = promise => promise.then(result => { markChanged(); return result; });
  return {
    ...store,
    // Les fonds livrés avec l'application et ceux installés s'ouvrent aussi ; les enregistrer en crée
    // une version personnelle dans l'atelier, sans toucher à l'original.
    async listScenes() {
      await loadInstalledLibrary();
      const own = await store.listScenes(), ids = new Set(own.map(item => item.id));
      return [...own, ...customScenes().filter(data => !ids.has(data.id))
        .map(data => ({ id: data.id, base: data.base, label: data.label, overlay: false, elements: data.elements.length }))];
    },
    readScene: async id => await store.readScene(id) ?? sceneData(id),
    saveScene: data => written(store.saveScene(data)),
    createScene: data => written(store.createScene(data)),
    deleteScene: id => written(store.deleteScene(id)),
    houseModels: async () => readHouses(),
    saveHouseModel: async (id, body) => { writeHouses([...readHouses().filter(item => item.id !== id), { id, ...body }]); return { id }; },
    deleteHouseModel: async id => { writeHouses(readHouses().filter(item => item.id !== id)); return { id }; },
    async uploadModel(file) {
      const model = await written(store.saveModel(file.name, new Uint8Array(await file.arrayBuffer())));
      registerLibraryModel(model.path, (await assetUrls())(model.path));
      return model;
    },
    async saveRecipe(data) { return register(await written(store.saveRecipe(data))); },
    async createRecipe(data) { return register(await written(store.createRecipe(data))); },
    deleteModel: (name, force) => written(store.deleteModel(name, force)),
    // Bibliothèques .wlpack et Blender passent par le serveur de développement.
    listLibraries: async () => [], libraryItems: async () => ({ recipes: [], models: [], trees: [], components: [] }),
    remoteLibraries: async () => ({ items: [] }), blender: async () => ({ available: false, installed: false, connected: false }),
    ...Object.fromEntries(['saveLibrary', 'deleteLibrary', 'exportLibrary', 'checkPack', 'importPack', 'publishLibrary', 'installLibrary',
      'blenderOpen', 'blenderInstall', 'blenderBuild', 'blenderPull'].map(name => [name, developerOnly])),
    saveTree: data => written(store.saveTree(data)),
    createTree: data => written(store.createTree(data)),
    deleteTree: id => written(store.deleteTree(id)),
    saveComponent: (family, data) => written(store.saveComponent(family, data)),
    createComponent: (family, data) => written(store.createComponent(family, data)),
    deleteComponent: (family, id) => written(store.deleteComponent(family, id))
  };
}
