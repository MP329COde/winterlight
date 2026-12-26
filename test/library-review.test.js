import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { buildRelease, checkArchive, comment, glbJson, prepare } from '../tools/library-review.mjs';
import { parseReleaseMeta, verifyArchive } from '../tools/library.mjs';
import { RULES_VERSION } from '../tools/library-rules.mjs';
import { createManifest } from '../src/photo-bake.js';
import { createSceneData } from '../src/scene-data.js';

const sha = data => createHash('sha256').update(data).digest('hex');
const glb = json => {
  const chunk = Buffer.from(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4, ' '));
  const header = Buffer.alloc(20);
  header.write('glTF'); header.writeUInt32LE(2, 4); header.writeUInt32LE(20 + chunk.length, 8); header.writeUInt32LE(chunk.length, 12); header.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([header, chunk]);
};

async function archive(work, files, extra = {}) {
  const staging = join(work, 'staging');
  await rm(staging, { recursive: true, force: true });
  const list = [];
  for (const [path, data] of Object.entries(files)) {
    await mkdir(dirname(join(staging, path)), { recursive: true });
    await writeFile(join(staging, path), data);
    list.push({ path, bytes: data.length, sha256: sha(data) });
  }
  const meta = { format: 1, id: 'veillee', kind: 'scene', name: 'Veillée', author: 'Ana', license: 'CC0-1.0', rulesVersion: RULES_VERSION,
    notes: '', date: '2026-12-22T10:00:00.000Z', variant: { id: 'veillee', scene: 'veillee' }, files: list, ...extra };
  await writeFile(join(staging, 'winterlight-item.json'), JSON.stringify(meta));
  const out = join(work, 'item.tar.gz');
  execFileSync('tar', ['-czf', out, 'winterlight-item.json', 'content'], { cwd: staging, env: { ...process.env, COPYFILE_DISABLE: '1' } });
  return out;
}

const scene = () => Buffer.from(JSON.stringify(createSceneData({ id: 'veillee', label: 'Veillée' })));
const withWork = run => async () => { const work = await mkdtemp(join(tmpdir(), 'wl-review-')); try { await run(work); } finally { await rm(work, { recursive: true, force: true }); } };

test('proposition conforme : examinée, préparée puis publiée avec la boucle rendue ici', withWork(async work => {
  const source = await archive(work, { 'content/scenes/veillee.json': scene() });
  const result = await checkArchive(source, join(work, 'item'));
  assert.deepEqual(result.errors, []);
  assert.match(comment(result), new RegExp(`/approuver ${result.sha256.slice(0, 12)}`));
  assert.equal((await prepare(join(work, 'item'), join(work, 'content'))).bake, 'veillee');
  assert.match(await readFile(join(work, 'content/bake-catalog.json'), 'utf8'), /veillee/);

  const baked = join(work, 'baked/veillee');
  await mkdir(baked, { recursive: true });
  const manifest = createManifest({ key: 'veillee-00000000', variant: 'veillee', scene: 'veillee', preset: 'draft', width: 4, height: 2, frames: 96, settings: {} });
  await writeFile(join(baked, 'manifest.json'), JSON.stringify(manifest));
  await writeFile(join(baked, 'loop.mp4'), 'v');
  await writeFile(join(baked, 'poster.webp'), 'p');
  const release = await buildRelease(join(work, 'item'), { out: join(work, 'out'), baked: join(work, 'baked'), proposer: 'ana-gh' });
  const meta = await verifyArchive(release.archive, await mkdtemp(join(work, 'check-')));
  assert.equal(meta.proposer, 'ana-gh');
  assert.ok(meta.files.some(file => file.path === 'baked/veillee/loop.mp4'));
  assert.equal(parseReleaseMeta(await readFile(join(work, 'out/notes.md'), 'utf8')).id, 'veillee');
}));

test('propositions hostiles refusées : ressource externe, scène de base, mention, empreinte', withWork(async work => {
  const external = await archive(work, { 'content/scenes/veillee.json': scene(), 'content/models/a.glb': glb({ asset: {}, images: [{ uri: 'https://ex.invalid/x.png' }] }) });
  const first = await checkArchive(external, await mkdtemp(join(work, 'a-')));
  assert.ok(first.errors.some(error => /externe/.test(error)), first.errors.join());
  const licence = await archive(work, { 'content/scenes/veillee.json': scene() }, { license: 'aucune', name: '@everyone' });
  const second = await checkArchive(licence, await mkdtemp(join(work, 'b-')));
  assert.equal(second.ok, false);
  assert.doesNotMatch(comment(second), /@everyone/);
  const tampered = await archive(work, { 'content/scenes/veillee.json': scene() }, { files: [{ path: 'content/scenes/veillee.json', sha256: sha('x') }] });
  await assert.rejects(checkArchive(tampered, await mkdtemp(join(work, 'c-'))), /sha256/);
  assert.throws(() => glbJson(Buffer.from('pas un glb')), /invalide/);
}));
