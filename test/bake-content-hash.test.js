import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { renderCodeHash, variantContentDeps, variantContentHash } from '../tools/bake.mjs';
import { bakeFresh, createManifest } from '../src/photo-bake.js';

const root = resolve(import.meta.dirname, '..');
const run = promisify(execFile);

async function content() {
  const dir = await mkdtemp(join(tmpdir(), 'winterlight-content-hash-'));
  for (const sub of ['scenes', 'trees', 'models', 'components/garland']) await mkdir(join(dir, sub), { recursive: true });
  await writeFile(join(dir, 'trees', 'nordmann.json'), JSON.stringify({ id: 'nordmann', topper: 'content/models/etoile.glb' }));
  await writeFile(join(dir, 'trees', 'bleu-glacier.json'), JSON.stringify({ id: 'bleu-glacier' }));
  await writeFile(join(dir, 'models', 'etoile.glb'), 'glb');
  await writeFile(join(dir, 'models', 'renne.glb'), 'glb');
  await writeFile(join(dir, 'components', 'garland', 'perles.json'), JSON.stringify({ id: 'perles' }));
  await writeFile(join(dir, 'scenes', 'veillee.json'), JSON.stringify({ id: 'veillee', elements: [
    { id: 's', type: 'tree', params: { model: 'mon-sapin' } }, { id: 'r', type: 'model', model: 'content/models/renne.glb' }] }));
  await writeFile(join(dir, 'trees', 'mon-sapin.json'), JSON.stringify({ id: 'mon-sapin' }));
  await writeFile(join(dir, 'bake-catalog.json'), JSON.stringify({ format: 1, preset: 'final', size: '2560x1440', variants: [
    { id: 'a', scene: 'fireplace', settings: { treeModel: 'nordmann' } },
    { id: 'b', scene: 'forest', settings: { treeModel: 'bleu-glacier' } }] }));
  return dir;
}

test('les dépendances de contenu d’une variante : scène, sapins, composants et modèles référencés', async () => {
  const dir = await content();
  try {
    assert.deepEqual(await variantContentDeps(dir, { scene: 'veillee' }, { treeModel: 'nordmann', garlandModel: 'perles' }), [
      'components/garland/perles.json', 'models/etoile.glb', 'models/renne.glb', 'scenes/veillee.json',
      'trees/mon-sapin.json', 'trees/nordmann.json']);
    // Sapin intégré (aucun fichier) : aucune dépendance, empreinte nulle.
    assert.equal(await variantContentHash(dir, { scene: 'tree' }, { treeModel: 'none' }), null);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('modifier le sapin d’une variante ne rend périmée que celle-ci', async () => {
  const dir = await content();
  try {
    const codeHash = await renderCodeHash();
    const hashes = async () => {
      const { stdout } = await run(process.execPath, [join(root, 'tools', 'bake.mjs'), '--hash', '--variants', 'a,b', '--content', dir], { cwd: root });
      return Object.fromEntries(stdout.trim().split('\n').map(line => line.split(' ')).map(([id, code, contentHash]) => {
        assert.equal(code, codeHash);
        return [id, contentHash];
      }));
    };
    const before = await hashes();
    assert.match(before.a, /^[0-9a-f]{16}$/);
    const manifests = Object.fromEntries(['a', 'b'].map(id => [id, createManifest({ key: 'k', variant: id, scene: 'fireplace',
      preset: 'final', width: 64, height: 36, frames: 30, settings: {}, codeHash, contentHash: before[id] })]));
    await writeFile(join(dir, 'trees', 'bleu-glacier.json'), JSON.stringify({ id: 'bleu-glacier', density: 2 }));
    const after = await hashes();
    assert.equal(after.a, before.a);
    assert.notEqual(after.b, before.b);
    assert.equal(bakeFresh(manifests.a, { codeHash, contentHash: after.a }), true);
    assert.equal(bakeFresh(manifests.b, { codeHash, contentHash: after.b }), false);
    // --hash seul : l'empreinte du code, qui ignore content/trees, scenes, models et components.
    const { stdout } = await run(process.execPath, [join(root, 'tools', 'bake.mjs'), '--hash'], { cwd: root });
    assert.equal(stdout.trim(), codeHash);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('manifeste ancien sans contentHash : à jour seulement sans dépendance de contenu', () => {
  const legacy = { codeHash: 'c0de' };
  assert.equal(bakeFresh(legacy, { codeHash: 'c0de', contentHash: null }), true);
  assert.equal(bakeFresh(legacy, { codeHash: 'c0de', contentHash: 'abcd' }), false);
  assert.equal(bakeFresh(legacy, { codeHash: 'autre', contentHash: null }), false);
});
