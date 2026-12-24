import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loops, split } from '../tools/loops.mjs';
import { missingPacks, totalBytes } from '../src/packs.js';

test('les paquets sont découpés avec leur empreinte, seule la base reste dans l’installateur léger', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'winterlight-loops-'));
  try {
    const input = join(dir, 'in');
    for (const id of ['fireplace', 'night']) {
      await mkdir(join(input, id), { recursive: true });
      await writeFile(join(input, id, 'loop.mp4'), id);
      await writeFile(join(input, id, 'manifest.json'), JSON.stringify({ format: 2, key: `${id}-1`, scene: id, label: id,
        width: 16, height: 9, fps: 30, frames: 2, video: 'loop.mp4', poster: null }));
    }
    assert.deepEqual((await loops(input)).map(loop => loop.id), ['fireplace', 'night']);
    const light = join(dir, 'light'), packs = join(dir, 'packs');
    await split({ input, light, packs, url: 'https://github.com/a/b/releases/download/v1/', base: ['fireplace'] });
    assert.ok(existsSync(join(light, 'fireplace', 'loop.mp4')));
    assert.ok(!existsSync(join(light, 'night')));
    const catalog = JSON.parse(await readFile(join(light, 'packs.json'), 'utf8'));
    assert.equal(catalog.url, 'https://github.com/a/b/releases/download/v1');
    assert.equal(await readFile(join(input, 'packs.json'), 'utf8'), await readFile(join(light, 'packs.json'), 'utf8'));
    for (const pack of catalog.packs) {
      const data = await readFile(join(packs, pack.file));
      assert.equal(pack.bytes, data.length);
      assert.equal(pack.sha256, createHash('sha256').update(data).digest('hex'));
    }
    await assert.rejects(split({ input, light, packs, url: 'http://ailleurs', base: [] }), /github/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('seuls les fonds absents sont proposés au téléchargement', () => {
  const missing = missingPacks([{ id: 'a', installed: true, bytes: 5 }, { id: 'b', installed: false, bytes: 7 }]);
  assert.deepEqual(missing.map(pack => pack.id), ['b']);
  assert.equal(totalBytes(missing), 7);
});
