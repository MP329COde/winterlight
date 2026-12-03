#!/usr/bin/env node
// Boucles précalculées par la CI, conservées dans une Release GitHub permanente
// (étiquette « baked-loops », marquée pré-version) : une archive <id>.tar par variante
// et manifests.json qui réunit leurs manifestes. Tout est incrémental : seules les
// variantes absentes ou périmées (code de rendu ou contenu modifié) sont recalculées,
// publiées ou téléchargées.
//
//   node tools/bake-release.mjs plan [--shards 7] [--all] [-- --preset final --size 2560x1440]
//       JSON {"stale": [...], "matrix": [{"shard": 1, "variants": "a,b"}, ...]} (CI)
//   node tools/bake-release.mjs push [--out baked]
//       publie les boucles valides de --out (crée la Release si besoin)
//   node tools/bake-release.mjs pull [--out baked] [--all]
//       télécharge les boucles publiées à jour qui manquent (ou sont périmées) en local
//   node tools/bake-release.mjs pull --stale-ok   idem, même si la boucle publiée est périmée (publication de secours)
//   node tools/bake-release.mjs status
//
// Nécessite la CLI gh connectée (en CI : GH_TOKEN et GH_REPO). Ne précalcule jamais :
// le précalcul se lance avec `npm run bake` (local) ou le workflow « Précalcul » (CI).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { validManifest } from '../src/photo-bake.js';

export const TAG = process.env.WINTERLIGHT_BAKE_TAG || 'baked-loops';
const root = resolve(import.meta.dirname, '..');
const SAFE_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

function sh(command, args, { allowFail = false, quiet = false } = {}) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (result.error) throw new Error(`${command} introuvable : ${result.error.message}`);
  if (result.status !== 0 && !allowFail) {
    throw new Error(`${command} ${args.slice(0, 3).join(' ')} a échoué :\n${(result.stderr || result.stdout).trim()}`);
  }
  if (!quiet && result.status === 0 && result.stderr?.trim() && command !== 'gh') process.stderr.write(result.stderr);
  return result;
}
const gh = (args, options) => sh('gh', args, options);
const bake = args => sh(process.execPath, [join(root, 'tools/bake.mjs'), ...args]).stdout;

// Manifestes publiés ({ id: manifest }), {} si la Release n'existe pas encore.
export async function remoteManifests() {
  const dir = await mkdtemp(join(tmpdir(), 'winterlight-manifests-'));
  try {
    const result = gh(['release', 'download', TAG, '-p', 'manifests.json', '-D', dir, '--clobber'], { allowFail: true });
    if (result.status !== 0) {
      if (/not found|no assets|release not found|404/i.test(result.stderr)) return {};
      throw new Error(`Lecture de la Release ${TAG} impossible :\n${result.stderr.trim()}`);
    }
    const data = JSON.parse(await readFile(join(dir, 'manifests.json'), 'utf8'));
    return Object.fromEntries(Object.entries(data).filter(([id, manifest]) => SAFE_ID.test(id) && validManifest(manifest)));
  } finally { await rm(dir, { recursive: true, force: true }); }
}

// Écrit les manifestes dans un dossier jetable et demande à bake.mjs lesquels sont périmés.
async function staleAgainst(manifests, extra = []) {
  const dir = await mkdtemp(join(tmpdir(), 'winterlight-plan-'));
  try {
    for (const [id, manifest] of Object.entries(manifests)) {
      await mkdir(join(dir, id), { recursive: true });
      await writeFile(join(dir, id, 'manifest.json'), JSON.stringify(manifest));
    }
    return bake(['--stale', '--manifests-only', '--out', dir, ...extra]).split('\n').map(line => line.trim()).filter(Boolean);
  } finally { await rm(dir, { recursive: true, force: true }); }
}

async function localManifests(out) {
  const result = {};
  if (!existsSync(out)) return result;
  for (const entry of await readdir(out, { withFileTypes: true })) {
    if (!entry.isDirectory() || !SAFE_ID.test(entry.name)) continue;
    try {
      const manifest = JSON.parse(await readFile(join(out, entry.name, 'manifest.json'), 'utf8'));
      if (validManifest(manifest) && existsSync(join(out, entry.name, manifest.video))) result[entry.name] = manifest;
    } catch { /* dossier incomplet : ignoré */ }
  }
  return result;
}

export function splitShards(ids, shards) {
  const count = Math.max(1, Math.min(shards, ids.length));
  const matrix = Array.from({ length: count }, (_, i) => ({ shard: i + 1, variants: [] }));
  ids.forEach((id, i) => matrix[i % count].variants.push(id));
  return ids.length ? matrix.map(item => ({ ...item, variants: item.variants.join(',') })) : [];
}

async function plan({ shards, extra, all }) {
  const stale = all ? bake(['--list', ...extra]).split('\n').map(line => line.trim()).filter(Boolean)
    : await staleAgainst(await remoteManifests(), extra);
  return { stale, matrix: splitShards(stale, shards) };
}

function ensureRelease() {
  if (gh(['release', 'view', TAG], { allowFail: true }).status === 0) return;
  gh(['release', 'create', TAG, '--prerelease', '--latest=false', '--title', 'Boucles précalculées (CI)',
    '--notes', 'Boucles vidéo précalculées par le workflow « Précalcul », une archive par variante. ' +
      'Mise à jour automatique : ne pas modifier à la main. Téléchargement local : npm run bake:pull.']);
}

async function push({ out }) {
  const local = await localManifests(out);
  const ids = Object.keys(local).sort();
  if (!ids.length) throw new Error(`Aucune boucle valide dans ${out}.`);
  ensureRelease();
  const dir = await mkdtemp(join(tmpdir(), 'winterlight-push-'));
  try {
    const archives = ids.map(id => {
      const file = join(dir, `${id}.tar`);
      // Vidéo déjà compressée : archive tar simple, sans les images intermédiaires.
      sh('tar', ['-cf', file, '--exclude', '.frames-*', '-C', out, id]);
      return file;
    });
    for (let i = 0; i < archives.length; i += 10) gh(['release', 'upload', TAG, '--clobber', ...archives.slice(i, i + 10)]);
    // Les manifestes sont publiés après les archives : un lecteur ne voit jamais un manifeste sans sa vidéo.
    const manifests = { ...await remoteManifests(), ...local };
    const file = join(dir, 'manifests.json');
    await writeFile(file, JSON.stringify(manifests, null, 2) + '\n');
    gh(['release', 'upload', TAG, '--clobber', file]);
  } finally { await rm(dir, { recursive: true, force: true }); }
  console.log(`${ids.length} boucle(s) publiée(s) dans la Release ${TAG} : ${ids.join(', ')}`);
}

async function pull({ out, all, extra, staleOk = false }) {
  const remote = await remoteManifests();
  if (!Object.keys(remote).length) throw new Error(`Aucune boucle publiée (Release ${TAG}) : lancez le workflow « Précalcul » ou npm run bake.`);
  const remoteStale = new Set(await staleAgainst(remote, extra));
  const localStale = new Set(bake(['--stale', '--out', out, ...extra]).split('\n').map(line => line.trim()).filter(Boolean));
  const wanted = Object.keys(remote).filter(id => (staleOk || !remoteStale.has(id)) && (all || localStale.has(id)));
  const missing = [...localStale].filter(id => !wanted.includes(id));
  await mkdir(out, { recursive: true });
  if (wanted.length) {
    const dir = await mkdtemp(join(tmpdir(), 'winterlight-pull-'));
    try {
      gh(['release', 'download', TAG, '-D', dir, '--clobber', ...wanted.flatMap(id => ['-p', `${id}.tar`])]);
      for (const id of wanted) {
        await rm(join(out, id), { recursive: true, force: true });
        sh('tar', ['-xf', join(dir, `${id}.tar`), '-C', out]);
      }
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
  bake(['--reindex', '--out', out]);
  console.log(wanted.length ? `${wanted.length} boucle(s) téléchargée(s) : ${wanted.join(', ')}` : 'Rien à télécharger.');
  if (missing.length) console.log(`Encore absentes ou périmées (à précalculer) : ${missing.join(', ')}`);
  return { wanted, missing };
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const split = rest.indexOf('--');
  const extra = split >= 0 ? rest.slice(split + 1) : [];
  const { values } = parseArgs({ args: split >= 0 ? rest.slice(0, split) : rest, options: {
    out: { type: 'string', default: 'baked' },
    shards: { type: 'string', default: '7' },
    all: { type: 'boolean', default: false },
    'stale-ok': { type: 'boolean', default: false }
  } });
  const out = resolve(root, values.out);
  if (command === 'plan') {
    const shards = Number(values.shards);
    if (!(Number.isInteger(shards) && shards > 0)) throw new Error(`--shards invalide : ${values.shards}`);
    console.log(JSON.stringify(await plan({ shards, extra, all: values.all })));
  } else if (command === 'push') await push({ out });
  else if (command === 'pull') await pull({ out, all: values.all, extra, staleOk: values['stale-ok'] });
  else if (command === 'status') {
    const remote = await remoteManifests();
    const stale = await staleAgainst(remote, extra);
    console.log(`Release ${TAG} : ${Object.keys(remote).length} boucle(s) publiée(s), ${stale.length} à (re)calculer${stale.length ? ` : ${stale.join(', ')}` : ''}.`);
  } else {
    console.error('Usage : node tools/bake-release.mjs plan|push|pull|status [--out baked] [--shards 7] [--all] [-- options de bake.mjs]');
    process.exit(2);
  }
}

if (resolve(process.argv[1] ?? '') === resolve(import.meta.filename)) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}
