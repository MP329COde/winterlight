#!/usr/bin/env node
// Préparation des boucles précalculées pour les installateurs. Ne précalcule rien et ne
// modifie jamais le dossier d'entrée.
//
//   node tools/loops.mjs slim  --in baked --out baked-slim [--crf 18]
//       réencode les vidéos (les originaux, quasi sans perte, restent la référence) ;
//   node tools/loops.mjs split --in baked-slim --light baked-light --packs dist-packs --url <adresse> [--base fireplace]
//       --light : contenu de l'installateur léger (boucles de base + packs.json) ;
//       --packs : une archive par boucle, à publier à l'adresse --url ;
//       --in    : reçoit aussi packs.json, c'est le contenu de l'installateur complet.
//
// bake.mjs n'est pas modifié : il entre dans l'empreinte de rendu, le toucher périmerait toutes les boucles.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { validManifest } from '../src/photo-bake.js';

const root = resolve(import.meta.dirname, '..');
const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

function run(command, args, env) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });
  if (result.status !== 0) throw new Error(`${command} a échoué : ${(result.stderr || result.error?.message || '').trim()}`);
}

export async function loops(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !ID.test(entry.name)) continue;
    try {
      const manifest = JSON.parse(await readFile(join(dir, entry.name, 'manifest.json'), 'utf8'));
      if (validManifest(manifest) && existsSync(join(dir, entry.name, manifest.video))) found.push({ id: entry.name, manifest });
    } catch { /* dossier incomplet : ignoré */ }
  }
  return found.sort((a, b) => a.id < b.id ? -1 : 1);
}

const reindex = dir => run(process.execPath, [join(root, 'tools/bake.mjs'), '--reindex', '--out', dir]);

export async function slim({ input, out, crf }) {
  const ffmpeg = createRequire(import.meta.url)('ffmpeg-static');
  const all = await loops(input);
  if (!all.length) throw new Error(`Aucune boucle dans ${input}.`);
  let before = 0, after = 0;
  for (const { id, manifest } of all) {
    const source = join(input, id, manifest.video), target = join(out, id, manifest.video);
    await rm(join(out, id), { recursive: true, force: true });
    await cp(join(input, id), join(out, id), { recursive: true, filter: path => !path.includes('.frames-') });
    const size = (await stat(source)).size;
    before += size;
    if (!(manifest.crf >= crf)) {
      // Mêmes réglages x264 que bake.mjs (une seule image clé par boucle), seul le CRF change.
      run(ffmpeg, ['-y', '-loglevel', 'error', '-i', source, '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf),
        '-profile:v', 'high', '-pix_fmt', 'yuv420p',
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
        '-g', String(manifest.frames), '-keyint_min', String(manifest.frames), '-sc_threshold', '0', '-bf', '2',
        '-x264-params', 'ipratio=1.0:pbratio=1.0', '-movflags', '+faststart', '-an', target]);
      const bytes = (await stat(target)).size;
      // Une boucle déjà très compacte peut grossir au réencodage : l'original est alors gardé.
      if (bytes >= size) await cp(source, target);
      else await writeFile(join(out, id, 'manifest.json'), `${JSON.stringify({ ...manifest, bytes, crf }, null, 1)}\n`);
    }
    const final = (await stat(target)).size;
    after += final;
    console.log(`${id} : ${(size / 1048576).toFixed(1)} → ${(final / 1048576).toFixed(1)} Mio`);
  }
  reindex(out);
  console.log(`${all.length} boucle(s) : ${(before / 1048576).toFixed(0)} → ${(after / 1048576).toFixed(0)} Mio`);
}

export async function split({ input, light, packs, url, base }) {
  if (!/^https:\/\/github\.com\//.test(url)) throw new Error(`--url doit commencer par https://github.com/ : ${url}`);
  const all = await loops(input);
  for (const id of base) if (!all.some(loop => loop.id === id)) throw new Error(`Boucle de base absente : ${id}`);
  await rm(light, { recursive: true, force: true });
  await rm(packs, { recursive: true, force: true });
  await mkdir(light, { recursive: true });
  await mkdir(packs, { recursive: true });
  const list = [];
  for (const { id, manifest } of all) {
    const file = `loop-${id}.tar`;
    // Vidéo déjà compressée : tar simple. COPYFILE_DISABLE évite les fichiers « ._ » de macOS.
    run('tar', ['-cf', join(packs, file), '-C', input, ...[manifest.video, manifest.poster, 'manifest.json']
      .filter(Boolean).map(name => `${id}/${name}`)], { COPYFILE_DISABLE: '1' });
    const data = await readFile(join(packs, file));
    list.push({ id, key: manifest.key, label: manifest.label ?? id, scene: manifest.scene, file, bytes: data.length,
      sha256: createHash('sha256').update(data).digest('hex') });
    if (base.includes(id)) await cp(join(input, id), join(light, id), { recursive: true });
  }
  const catalog = `${JSON.stringify({ format: 1, url: url.replace(/\/+$/, ''), packs: list }, null, 1)}\n`;
  await writeFile(join(light, 'packs.json'), catalog);
  await writeFile(join(input, 'packs.json'), catalog);
  reindex(light);
  console.log(`${list.length} paquet(s) dans ${packs}, ${base.length} boucle(s) de base dans ${light}.`);
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { values } = parseArgs({ args: rest, options: {
    in: { type: 'string', default: 'baked' }, out: { type: 'string', default: 'baked-slim' },
    crf: { type: 'string', default: '18' }, light: { type: 'string', default: 'baked-light' },
    packs: { type: 'string', default: 'dist-packs' }, url: { type: 'string', default: '' },
    base: { type: 'string', default: 'fireplace' }
  } });
  const input = resolve(root, values.in);
  if (command === 'slim') {
    const crf = Number(values.crf), out = resolve(root, values.out);
    if (!(crf >= 0 && crf <= 51)) throw new Error(`CRF invalide : ${values.crf}`);
    if (out === input) throw new Error('--out doit différer de --in : les originaux ne sont jamais écrasés.');
    await slim({ input, out, crf });
  } else if (command === 'split') {
    await split({ input, light: resolve(root, values.light), packs: resolve(root, values.packs), url: values.url,
      base: values.base.split(',').filter(Boolean) });
  } else {
    console.error('Usage : node tools/loops.mjs slim|split [options]');
    process.exit(2);
  }
}

if (resolve(process.argv[1] ?? '') === resolve(import.meta.filename)) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}
