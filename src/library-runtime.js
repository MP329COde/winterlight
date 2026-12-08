// Créations installées depuis la bibliothèque partagée (src-tauri/src/library.rs) : chargées au
// démarrage, avant l'interface et le fond, pour que leurs scènes, modèles, sapins et boucles
// soient connus dès la lecture des réglages.
import { registerScene } from './scene-registry.js';
import { registerLibraryModel } from './scene-overlay.js';
import { registerLibraryLoop } from './photo-store.js';
import { addLibraryTrees } from './tree-models.js';

export const installed = [];

export async function loadInstalledLibrary() {
  if (typeof window === 'undefined' || !window.__TAURI_INTERNALS__) return installed;
  try {
    const { invoke, convertFileSrc } = await import('@tauri-apps/api/core');
    const items = await invoke('library_installed');
    const trees = [];
    for (const item of items) {
      try {
        const dir = String(item.dir).replace(/[\\/]+$/, '');
        const url = path => convertFileSrc(`${dir}/${path}`);
        registerScene(item.scene, { expectedId: item.id, silent: true });
        for (const file of item.meta.files ?? []) {
          if (file.path.startsWith('content/models/')) registerLibraryModel(file.path, url(file.path));
        }
        trees.push(...(item.trees ?? []));
        const variant = item.meta.variant;
        if (variant?.id) {
          const manifest = await fetch(url(`baked/${variant.id}/manifest.json`)).then(r => r.ok ? r.json() : null).catch(() => null);
          if (manifest?.key) registerLibraryLoop({ id: variant.id, dir: variant.id, base: url('baked/'), visualKey: manifest.key,
            scene: manifest.scene ?? item.id, settings: manifest.settings ?? variant.settings ?? {},
            width: manifest.width, height: manifest.height, frames: manifest.frames });
        }
        installed.push({ id: item.id, name: item.meta.name, author: item.meta.author, license: item.meta.license, date: item.meta.date, local: item.meta.local === true });
      } catch (error) { console.warn(`Création « ${item?.id} » ignorée : ${error.message}`); }
    }
    if (trees.length) addLibraryTrees(trees);
  } catch (error) { console.warn('Bibliothèque installée indisponible', error); }
  return installed;
}
