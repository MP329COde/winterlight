// Créations importées depuis un fichier (src-tauri/src/library.rs) et créations de
// l'atelier (éditeur et page Créer) : chargées au démarrage, avant l'interface et le fond, pour que
// leurs scènes, modèles, sapins, décors et boucles soient connus dès la lecture des réglages.
import { registerScene, sceneData } from './scene-registry.js';
import { registerLibraryModel } from './scene-overlay.js';
import { localLoopFresh } from './photo-bake.js';
import { registerLibraryLoop, renderHash } from './photo-store.js';
import { addLibraryTrees } from './tree-models.js';
import { addLibraryDecor } from './decor-models.js';
import { BUILTIN_TREE_IDS } from './tree-model-data.js';
import { COMPONENT_FAMILIES } from './component-models.js';
import { isBaseId } from './scene-data.js';
import { refreshModelChoices } from './settings.js';
import { assetUrls, isNative, nativeFs, store } from './studio/native.js';

export const installed = [];

const fetchJson = url => fetch(url).then(response => response.ok ? response.json() : null).catch(() => null);

async function registerLoop(id, variant, base, scene, fresh = () => true) {
  const manifest = await fetchJson(`${base}baked/${variant}/manifest.json`);
  if (manifest?.key && fresh(manifest)) registerLibraryLoop({ id: variant, dir: variant, base: `${base}baked/`, visualKey: manifest.key,
    scene: manifest.scene ?? id, settings: manifest.settings ?? {}, width: manifest.width, height: manifest.height, frames: manifest.frames });
}

async function loadShared() {
  const { invoke, convertFileSrc } = await import('@tauri-apps/api/core');
  const items = await invoke('library_installed');
  const trees = [], decor = [];
  for (const item of items) {
    try {
      const dir = String(item.dir).replace(/[\\/]+$/, '');
      const url = path => convertFileSrc(`${dir}/${path}`);
      const kind = item.meta.kind ?? 'scene';
      for (const file of item.meta.files ?? []) {
        if (file.path.startsWith('content/models/')) registerLibraryModel(file.path, url(file.path));
      }
      // Une création reçue ne remplace jamais un sapin, un décor ou une scène intégrés.
      trees.push(...(item.trees ?? []).filter(tree => !BUILTIN_TREE_IDS.has(tree?.id)));
      decor.push(...(item.components ?? []).filter(([family, id]) => !Object.hasOwn(COMPONENT_FAMILIES[family]?.presets ?? {}, id)));
      if (kind === 'scene' && !isBaseId(item.id)) {
        registerScene(item.scene, { expectedId: item.id, silent: true });
        const variant = item.meta.variant?.id;
        if (variant) await registerLoop(item.id, variant, url(''), item.scene);
      }
      installed.push({ id: item.id, kind, family: item.meta.family, files: item.meta.files, name: item.meta.name, author: item.meta.author,
        license: item.meta.license, date: item.meta.date, derivedFrom: item.meta.derivedFrom, local: item.meta.local === true });
    } catch (error) { console.warn(`Création « ${item?.id} » ignorée : ${error.message}`); }
  }
  return { trees, decor };
}

async function loadStudio() {
  const url = await assetUrls();
  for (const model of await store.listModels()) registerLibraryModel(model.path, url(model.path));
  const trees = (await store.listTrees()).filter(tree => tree.custom && !tree.error).map(({ builtin, custom, ...def }) => def);
  const decor = Object.entries(await store.listComponents()).flatMap(([family, spec]) => spec.presets
    .filter(preset => preset.custom).map(({ id, name, base, params }) => [family, id, { id, name, base, ...(params ? { params } : {}) }]));
  for (const item of await store.listScenes()) {
    if (item.error) continue;
    try {
      const data = registerScene(await store.readScene(item.id), { expectedId: item.id, silent: true });
      if (!item.overlay) installed.push({ id: item.id, kind: 'scene', name: data.label.fr, local: true });
    } catch (error) { console.warn(`Création « ${item.id} » ignorée : ${error.message}`); }
  }
  // Boucles rendues sur cette machine : écartées (rendu en temps réel) si le moteur ou la scène a changé.
  const codeHash = await renderHash();
  for (const entry of await nativeFs.list('baked')) {
    const data = entry.dir ? sceneData(entry.name) : null;
    if (data) await registerLoop(entry.name, entry.name, url(''), data,
      manifest => localLoopFresh(manifest, { codeHash, scene: data }));
  }
  return { trees, decor };
}

let loading = null;
export function loadInstalledLibrary() {
  if (!isNative()) return Promise.resolve(installed);
  loading ??= (async () => {
    for (const load of [loadShared, loadStudio]) {
      try {
        const { trees, decor } = await load();
        if (trees.length) addLibraryTrees(trees);
        if (decor.length) addLibraryDecor(decor);
      } catch (error) { console.warn('Bibliothèque installée indisponible', error); }
    }
    refreshModelChoices();
    return installed;
  })();
  return loading;
}
