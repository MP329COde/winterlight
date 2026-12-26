// Contenu d'une création partageable (scène, modèle de sapin ou décor) et copie d'une création installée
// dans l'atelier pour la retravailler. Module pur : les accès fichiers sont fournis par l'appelant.
import { ID_PATTERN, validModelPath } from '../scene-data.js';
import { RULES_VERSION } from '../../tools/library-rules.mjs';

/** Limite des pièces jointes d'un ticket GitHub (proposition). */
export const ATTACHMENT_LIMIT = 25 * 1024 * 1024;
export const KINDS = { scene: 'Scène', tree: 'Modèle de sapin', component: 'Décor' };
const decoder = new TextDecoder(), encoder = new TextEncoder();
const FAMILY = /^[a-z][A-Za-z]{0,30}Model$/;

export const contentPath = (kind, id, family) => kind === 'tree' ? `content/trees/${id}.json`
  : kind === 'component' ? `content/components/${family}/${id}.json` : `content/scenes/${id}.json`;

const json = async (fs, path) => {
  const bytes = await fs.read(path);
  return bytes === null ? null : JSON.parse(decoder.decode(bytes));
};

// Chaînes « content/models/… » présentes n'importe où dans un JSON.
function modelRefs(value, found) {
  if (typeof value === 'string') { if (validModelPath(value)) found.add(value); }
  else if (Array.isArray(value)) value.forEach(item => modelRefs(item, found));
  else if (value && typeof value === 'object') Object.values(value).forEach(item => modelRefs(item, found));
}

/** Fichiers de l'atelier qui composent une création : { files: [chemins], scene, loop: boolean }. */
export async function collectFiles(fs, { kind = 'scene', id, family }) {
  const main = contentPath(kind, id, family);
  const data = await json(fs, main);
  if (!data) throw new Error(`Création introuvable : ${main}`);
  const files = new Set([main]), models = new Set();
  modelRefs(data, models);
  const include = async path => {
    const dependency = await json(fs, path);
    if (!dependency) return; // modèle intégré à l'application
    files.add(path);
    modelRefs(dependency, models);
  };
  let loop = false;
  if (kind === 'scene') {
    for (const element of data.elements ?? []) {
      const tree = element.type === 'tree' ? element.params?.model : null;
      if (typeof tree === 'string' && ID_PATTERN.test(tree)) await include(`content/trees/${tree}.json`);
    }
    for (const [key, value] of Object.entries(data.settings ?? {})) {
      if (typeof value !== 'string' || !ID_PATTERN.test(value)) continue;
      if (key === 'treeModel') await include(`content/trees/${value}.json`);
      else if (FAMILY.test(key)) await include(`content/components/${key}/${value}.json`);
    }
    const manifest = await json(fs, `baked/${id}/manifest.json`);
    if (manifest) {
      loop = true;
      for (const name of ['manifest.json', manifest.video, manifest.poster]) if (name) files.add(`baked/${id}/${name}`);
    }
  }
  for (const ref of models) files.add(ref);
  return { files: [...files].sort(), data, loop };
}

/** Inventaire (sans la liste des fichiers, ajoutée à l'empaquetage). */
export function packageMeta({ kind = 'scene', id, family, data, author = '', license = '', notes = '', credits = null, now = new Date() }) {
  const name = data.label?.fr ?? data.name?.fr ?? data.label ?? data.name ?? id;
  return {
    id, kind, ...(family ? { family } : {}), name: String(name).slice(0, 80), author: author.trim().slice(0, 60),
    license, notes: notes.trim().slice(0, 2000), rulesVersion: RULES_VERSION, date: now.toISOString(),
    ...(credits ? { derivedFrom: credits } : {}),
    ...(kind === 'scene' ? { variant: { id, scene: id, label: String(name).slice(0, 80), settings: {} } } : {})
  };
}

/** Auteurs des créations d'origine, par identifiant dans l'atelier (content/credits.json). */
export async function readCredits(fs) { return (await json(fs, 'content/credits.json').catch(() => null)) ?? {}; }
export const creditKey = ({ kind = 'scene', id, family }) => [kind, family, id].filter(Boolean).join('/');

function freeId(base, taken) {
  const root = base.slice(0, 36).replace(/-+$/, '') || 'creation';
  if (!taken.has(root)) return root;
  for (let n = 2; ; n++) if (!taken.has(`${root}-${n}`)) return `${root}-${n}`;
}

/**
 * Copie une création installée (library/<id>/…) dans l'atelier sous un nouvel identifiant, avec ses
 * modèles, et mémorise l'auteur d'origine. Un fichier différent déjà présent n'est jamais écrasé.
 */
export async function remix(fs, item, { suffix = 'remix' } = {}) {
  const { id, kind = 'scene', family } = item;
  const source = path => `library/${id}/${path}`;
  const paths = (item.files ?? []).map(file => file.path).filter(path => path.startsWith('content/'));
  const main = contentPath(kind, id, family);
  const data = await json(fs, source(main));
  if (!data) throw new Error(`Création introuvable : ${id}`);
  const renamed = new Map();
  for (const path of paths) {
    if (path === main) continue;
    const bytes = await fs.read(source(path));
    if (bytes === null) continue;
    let target = path;
    const existing = await fs.read(target);
    if (existing !== null && !same(existing, bytes)) {
      // Seuls les modèles sont renommés : un sapin ou un décor personnel de même identifiant est gardé.
      if (!path.startsWith('content/models/')) continue;
      target = path.replace('content/models/', `content/models/${id.slice(0, 20)}-`);
      renamed.set(path, target);
    }
    await fs.write(target, bytes);
  }
  const folder = main.slice(0, main.lastIndexOf('/'));
  const taken = new Set((await fs.list(folder)).map(file => file.name.replace(/\.json$/, '')));
  const newId = freeId(`${id}-${suffix}`, taken);
  let text = JSON.stringify({ ...data, id: newId }, null, 2);
  for (const [from, to] of renamed) text = text.replaceAll(`"${from}"`, `"${to}"`);
  const copy = JSON.parse(text);
  const relabel = value => typeof value?.fr === 'string' ? { ...value, fr: `${value.fr} (remix)`.slice(0, 80) } : value;
  if (copy.label) copy.label = relabel(copy.label);
  if (copy.name) copy.name = relabel(copy.name);
  await fs.write(contentPath(kind, newId, family), encoder.encode(`${JSON.stringify(copy, null, 2)}\n`));
  const credits = await readCredits(fs);
  credits[creditKey({ kind, id: newId, family })] = { id, name: item.name ?? id, author: item.author ?? '', license: item.license ?? '' };
  await fs.write('content/credits.json', encoder.encode(`${JSON.stringify(credits, null, 2)}\n`));
  return { id: newId, kind, family, data: copy };
}

const same = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

const line = (label, value) => value ? `**${label}** : ${value}` : null;

/** Ticket de proposition : la personne y glisse l'archive, puis le valide elle-même. */
export function proposalIssue(meta) {
  return {
    title: `[Proposition] ${meta.name} (${meta.id})`,
    body: ['**Glissez ici le fichier** `' + `${meta.id}.winterlight.tar.gz` + '` (dossier Téléchargements), puis envoyez.', '',
      line('Type', KINDS[meta.kind]), line('Auteur', meta.author), line('Licence', meta.license),
      line('Inspirée de', meta.derivedFrom && `${meta.derivedFrom.name}${meta.derivedFrom.author ? ` (${meta.derivedFrom.author})` : ''}`),
      line('Notes', meta.notes), '',
      `J’ai lu et j’accepte les règles de la bibliothèque (version ${meta.rulesVersion}).`].filter(part => part !== null).join('\n')
  };
}

export const REPORT_REASONS = ['Contenu inapproprié', 'Droit d’auteur ou marque', 'Donnée personnelle', 'Ne fonctionne pas', 'Autre'];

export function reportIssue(item, reason, details = '') {
  return {
    title: `[Signalement] ${item.name ?? item.id} (${item.id})`,
    body: [line('Publication', item.tag), line('Motif', reason), '', String(details).slice(0, 2000)].filter(part => part !== null).join('\n')
  };
}

/** Recherche (sans accents ni casse) et filtres du catalogue. */
export function filterItems(items, { query = '', kind = 'all', origin = 'all', installedIds = new Set() } = {}) {
  const plain = text => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const words = plain(query).split(/\s+/).filter(Boolean);
  return items.filter(item => {
    if (kind !== 'all' && (item.kind ?? 'scene') !== kind) return false;
    if (origin === 'official' && !item.official) return false;
    if (origin === 'community' && item.official) return false;
    if (origin === 'installed' && !installedIds.has(item.id)) return false;
    const haystack = plain([item.name, item.author, item.id, item.notes, item.description, KINDS[item.kind ?? 'scene']].join(' '));
    return words.every(word => haystack.includes(word));
  });
}
