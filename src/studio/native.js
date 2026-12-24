// Atelier dans l'application : accès fichiers par les commandes natives (src-tauri/src/studio.rs).
import { createContentStore } from './content-store.js';

export const isNative = () => typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;
const core = () => import('@tauri-apps/api/core');
export const invoke = async (command, args, options) => (await core()).invoke(command, args, options);

export const nativeFs = {
  list: dir => invoke('studio_list', { dir }),
  async read(path) {
    try { return new Uint8Array(await invoke('studio_read', { path })); }
    catch (error) { if (String(error) === 'absent') return null; throw new Error(String(error)); }
  },
  write: (path, bytes) => invoke('studio_write', bytes, { headers: { 'x-path': path } }),
  remove: path => invoke('studio_remove', { path })
};

export const store = createContentStore(nativeFs);

/** URL lisible par le navigateur d'un fichier de l'atelier (protocole asset). */
export async function assetUrls() {
  const { convertFileSrc } = await core();
  const dir = String(await invoke('studio_dir')).replace(/[\\/]+$/, '');
  return path => convertFileSrc(`${dir}/${path}`);
}

export const openStudio = query => invoke('open_studio', { query });
export const openLibraryIssue = (title, body) => invoke('open_library_issue', { title, body });
