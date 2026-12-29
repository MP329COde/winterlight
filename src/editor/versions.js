// Historique de versions d'une scène, indépendant du fichier : il survit à un abandon, à un écrasement
// et à la suppression de la scène. Dans l'éditeur, des fichiers sur le disque (tools/version-files.mjs) ;
// dans l'application, sans serveur, la base du navigateur (IndexedDB).
export const MAX_VERSIONS = 50;

// Une version identique à la dernière n'en crée pas une nouvelle.
export const isNewVersion = (list, doc) => !list.length || list[list.length - 1].doc !== doc;

// Au-delà de la limite, les plus anciennes partent, sauf la toute première (l'état d'origine).
export function overflow(list, limit = MAX_VERSIONS) {
  return list.length > limit ? list.slice(1, list.length - limit + 1) : [];
}

const request = req => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

export function createVersionStore(factory = globalThis.indexedDB, name = 'winterlight-versions') {
  let opening = null;
  const open = () => opening ??= new Promise((resolve, reject) => {
    const req = factory.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('versions', { keyPath: 'key', autoIncrement: true }).createIndex('scene', 'scene');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error); };
  });
  const store = async mode => (await open()).transaction('versions', mode).objectStore('versions');
  const list = async scene => request((await store('readonly')).index('scene').getAll(scene));

  return {
    list,
    // doc : texte JSON de la scène ; author : 'moi' | 'ia' | 'origine' ; thumb : image (data:) ou ''.
    async add({ scene, doc, author, thumb = '' }) {
      const known = await list(scene);
      if (!isNewVersion(known, doc)) return false;
      const entry = { scene, doc, author, thumb, at: Date.now() };
      await request((await store('readwrite')).add(entry));
      for (const old of overflow([...known, entry])) await request((await store('readwrite')).delete(old.key));
      return true;
    },
    // Dernière version de chaque scène connue (pour retrouver les scènes supprimées).
    async latest() {
      const all = await request((await store('readonly')).getAll());
      return [...new Map(all.map(entry => [entry.scene, entry])).values()];
    }
  };
}

export function createDiskVersionStore(api) {
  return {
    list: scene => api.listVersions(scene),
    latest: () => api.latestVersions(),
    add: async ({ scene, doc, author, thumb = '' }) => (await api.addVersion(scene, { doc, author, thumb })).added
  };
}
