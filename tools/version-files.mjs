// Versions des scènes de l'éditeur, en fichiers sur cet ordinateur : .winterlight/versions/<scène>/<date>.json,
// à côté du dossier de contenu. Le dossier .winterlight est ignoré par git.
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { ID_PATTERN } from '../src/scene-data.js';
import { isNewVersion, overflow } from '../src/editor/versions.js';

export const versionsDir = content => join(dirname(content), '.winterlight', 'versions');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const folder = (content, scene) => {
  if (typeof scene !== 'string' || !ID_PATTERN.test(scene)) throw fail(`Identifiant invalide : « ${scene} ».`);
  return join(versionsDir(content), scene);
};
const names = async path => (await readdir(path).catch(error => { if (error.code === 'ENOENT') return []; throw error; }));
const files = async path => (await names(path)).filter(name => /^\d+\.json$/.test(name)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
const read = async path => { try { return JSON.parse(await readFile(path, 'utf8')); } catch { return null; } };

export async function listVersions(content, scene) {
  const path = folder(content, scene);
  const entries = await Promise.all((await files(path)).map(async name => {
    const entry = await read(join(path, name));
    return entry && { ...entry, key: parseInt(name, 10) };
  }));
  return entries.filter(Boolean);
}

export async function latestVersions(content) {
  const scenes = (await names(versionsDir(content))).filter(name => ID_PATTERN.test(name));
  return (await Promise.all(scenes.map(async scene => (await listVersions(content, scene)).at(-1)))).filter(Boolean);
}

export async function addVersion(content, scene, { doc, author, thumb = '' } = {}) {
  if (typeof doc !== 'string' || !doc) throw fail('Version vide.');
  const path = folder(content, scene), known = await listVersions(content, scene);
  if (!isNewVersion(known, doc)) return false;
  // La date sert de nom : toujours après la précédente, même deux fois dans la même milliseconde.
  const at = Math.max(Date.now(), (known.at(-1)?.key ?? 0) + 1);
  const entry = { scene, doc, author: String(author ?? 'moi'), thumb: String(thumb), at };
  await mkdir(path, { recursive: true });
  await writeFile(join(path, `${at}.json`), JSON.stringify(entry));
  for (const old of overflow([...known, { ...entry, key: at }])) await unlink(join(path, `${old.key}.json`)).catch(() => {});
  return true;
}
