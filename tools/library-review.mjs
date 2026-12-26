#!/usr/bin/env node
// Examen en ligne d'une proposition (workflow de la bibliothèque, tools/library-ci/valider.yml). L'archive vient
// d'une personne inconnue : chemins, empreintes, règles et modèles 3D sont vérifiés avant tout rendu.
//
//   node tools/library-review.mjs check   <archive> [--out dossier]      verdict (verdict.json, comment.md)
//   node tools/library-review.mjs prepare <dossier>                      copie la scène dans content/ pour le rendu
//   node tools/library-review.mjs release <dossier> --proposer <login> --out <dossier> [--baked baked]
//                                                                       archive finale, notes et titre du brouillon
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { upsertVariant, validateCatalog, validateSceneData } from '../src/scene-data.js';
import { BUILTIN_TREE_IDS, validateTreeModel } from '../src/tree-model-data.js';
import { COMPONENT_FAMILIES, validateComponentModel } from '../src/component-models.js';
import { validManifest } from '../src/photo-bake.js';
import { ARCHIVE_SUFFIX, ITEM_FILE, notesWithMeta, releaseTag, verifyArchive } from './library.mjs';
import { checkProposal } from './library-rules.mjs';
import { readCatalog } from './scene-files.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const run = promisify(execFile);
const sha256 = async path => createHash('sha256').update(await readFile(path)).digest('hex');
const kindOf = meta => meta.kind ?? 'scene';
// Texte d'une personne inconnue dans un commentaire : ni mention, ni balise, ni mise en forme.
const quote = text => String(text ?? '').replace(/[@<>`*_[\]|\r\n]/g, ' ').slice(0, 200);

/** JSON d'un modèle .glb (premier bloc), pour appliquer les mêmes règles qu'aux .gltf. */
export function glbJson(bytes) {
  if (bytes.length < 20 || bytes.toString('latin1', 0, 4) !== 'glTF' || bytes.readUInt32LE(16) !== 0x4e4f534a) throw new Error('En-tête glTF invalide.');
  return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
}

export async function checkArchive(archive, unpacked) {
  const errors = [];
  await mkdir(unpacked, { recursive: true });
  const meta = await verifyArchive(archive, unpacked);
  const files = [];
  for (const file of meta.files) {
    const path = join(unpacked, file.path);
    const entry = { path: file.path, bytes: (await stat(path)).size };
    if (/\.(glb|gltf)$/i.test(file.path)) {
      try { entry.gltf = file.path.toLowerCase().endsWith('.glb') ? glbJson(await readFile(path)) : JSON.parse(await readFile(path, 'utf8')); }
      catch { errors.push(`${file.path} : modèle illisible.`); }
    }
    files.push(entry);
    if (file.path.startsWith('content/') && file.path.endsWith('.json')) {
      try {
        const data = JSON.parse(await readFile(path, 'utf8'));
        const id = file.path.split('/').pop().slice(0, -5);
        if (file.path.startsWith('content/scenes/')) {
          const scene = validateSceneData(data, { expectedId: id });
          if (scene.base === 'photo' || ['fireplace', 'forest', 'tree', 'night', 'cabin'].includes(id)) errors.push('Une scène de base ne peut pas être remplacée.');
        } else if (file.path.startsWith('content/trees/')) {
          validateTreeModel(data);
          if (BUILTIN_TREE_IDS.has(id)) errors.push(`${file.path} : un sapin intégré ne peut pas être remplacé.`);
        } else {
          const family = file.path.split('/')[2];
          validateComponentModel(family, data);
          if (Object.hasOwn(COMPONENT_FAMILIES[family].presets, id)) errors.push(`${file.path} : un décor intégré ne peut pas être remplacé.`);
        }
      } catch (error) { errors.push(`${file.path} : ${error.message}`); }
    }
  }
  const verdict = checkProposal(meta, files, (await stat(archive)).size);
  errors.push(...verdict.errors);
  return { ok: !errors.length, errors, review: verdict.review, meta, sha256: await sha256(archive) };
}

export function comment(result) {
  if (!result.ok) return `### ❌ Proposition refusée par les contrôles automatiques\n\n${result.errors.map(error => `- ${quote(error)}`).join('\n')}\n\nCorrigez puis mettez à jour le ticket avec une nouvelle archive.`;
  const short = result.sha256.slice(0, 12);
  return [`### ✅ Contrôles automatiques réussis`, '', `« ${quote(result.meta.name)} » · ${kindOf(result.meta)} · ${quote(result.meta.license)} · ${result.meta.files.length} fichier(s)`, '',
    '**À vérifier par une personne :**', ...result.review.map(line => `- [ ] ${quote(line)}`), '',
    `La personne qui gère la bibliothèque lance le rendu et prépare le brouillon en commentant : \`/approuver ${short}\``,
    'Rien n’est visible dans l’application avant la publication manuelle du brouillon.', '', `<!-- winterlight-sha ${result.sha256} -->`].join('\n');
}

/** Copie le contenu vérifié dans content/ (machine de rendu jetable) et inscrit la scène au catalogue. */
export async function prepare(unpacked, target = join(root, 'content')) {
  const meta = JSON.parse(await readFile(join(unpacked, ITEM_FILE), 'utf8'));
  for (const file of meta.files.filter(item => item.path.startsWith('content/'))) {
    const to = join(target, file.path.slice('content/'.length));
    await mkdir(dirname(to), { recursive: true });
    await cp(join(unpacked, file.path), to);
  }
  if (kindOf(meta) !== 'scene') return { bake: null };
  const catalog = upsertVariant(await readCatalog(target), { id: meta.id, scene: meta.id, settings: {}, label: String(meta.name) });
  await writeFile(join(target, 'bake-catalog.json'), `${JSON.stringify(validateCatalog(catalog), null, 2)}\n`);
  return { bake: meta.id };
}

/** Archive publiée : la boucle fournie par la personne est remplacée par celle rendue ici. */
export async function buildRelease(unpacked, { out, baked, proposer, now = new Date() }) {
  const meta = JSON.parse(await readFile(join(unpacked, ITEM_FILE), 'utf8'));
  meta.files = meta.files.filter(file => !file.path.startsWith('baked/'));
  meta.proposer = proposer;
  meta.date = now.toISOString();
  await rm(join(unpacked, 'baked'), { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const extras = [];
  if (kindOf(meta) === 'scene') {
    const folder = join(baked, meta.id);
    const manifest = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'));
    if (!validManifest(manifest) || !existsSync(join(folder, manifest.video))) throw new Error('Boucle rendue absente ou invalide.');
    meta.variant = { id: meta.id, scene: meta.id, label: String(meta.name), settings: {} };
    for (const name of ['manifest.json', manifest.video, manifest.poster].filter(Boolean)) {
      const path = `baked/${meta.id}/${name}`;
      await mkdir(dirname(join(unpacked, path)), { recursive: true });
      await cp(join(folder, name), join(unpacked, path));
      meta.files.push({ path, bytes: (await stat(join(folder, name))).size, sha256: await sha256(join(folder, name)) });
      if (name !== 'manifest.json') { const copy = join(out, name); await cp(join(folder, name), copy); extras.push(copy); }
    }
  }
  await writeFile(join(unpacked, ITEM_FILE), `${JSON.stringify(meta, null, 2)}\n`);
  const archive = join(out, `${meta.id}${ARCHIVE_SUFFIX}`);
  await run('tar', ['-czf', resolve(archive), ITEM_FILE, ...new Set(meta.files.map(file => file.path.split('/')[0]))],
    { cwd: unpacked, env: { ...process.env, COPYFILE_DISABLE: '1' } });
  const summary = { ...meta, files: meta.files.map(({ path, bytes }) => ({ path, bytes })) };
  await writeFile(join(out, 'notes.md'), notesWithMeta(`Licence ${meta.license}. Proposée par ${quote(proposer)}.`, summary));
  await writeFile(join(out, 'release.json'), JSON.stringify({ tag: releaseTag(meta), title: `${quote(meta.name)} (${meta.id})`, assets: [archive, ...extras] }));
  return { tag: releaseTag(meta), archive, extras };
}

async function main(argv) {
  const { values, positionals: [command, target] } = parseArgs({ args: argv, allowPositionals: true, options: {
    out: { type: 'string', default: 'review' }, baked: { type: 'string', default: 'baked' }, proposer: { type: 'string', default: '' } } });
  if (command === 'check' && target) {
    const out = resolve(values.out);
    await mkdir(join(out, 'item'), { recursive: true });
    let result;
    try { result = await checkArchive(target, join(out, 'item')); }
    catch (error) { result = { ok: false, errors: [error.message], sha256: await sha256(target) }; }
    await writeFile(join(out, 'verdict.json'), JSON.stringify({ ok: result.ok, sha256: result.sha256, errors: result.errors }));
    await writeFile(join(out, 'comment.md'), comment(result));
    return result.ok ? 0 : 1;
  }
  if (command === 'prepare' && target) {
    const { bake } = await prepare(resolve(target));
    console.log(bake ?? '');
    return 0;
  }
  if (command === 'release' && target && values.proposer) {
    console.log((await buildRelease(resolve(target), { out: resolve(values.out), baked: resolve(values.baked), proposer: values.proposer })).tag);
    return 0;
  }
  console.error('Usage : node tools/library-review.mjs check <archive> | prepare <dossier> | release <dossier> --proposer <login>');
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => { console.error(error.message); process.exitCode = 1; });
}
