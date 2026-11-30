import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { splitShards } from '../tools/bake-release.mjs';

test('splitShards répartit les variantes à recalculer sur au plus N machines', () => {
  assert.deepEqual(splitShards([], 7), []);
  assert.deepEqual(splitShards(['a'], 7), [{ shard: 1, variants: 'a' }]);
  assert.deepEqual(splitShards(['a', 'b', 'c', 'd', 'e'], 2), [{ shard: 1, variants: 'a,c,e' }, { shard: 2, variants: 'b,d' }]);
});

test('bake --stale liste tout le catalogue sans boucles, et --check échoue', async () => {
  const out = await mkdtemp(join(tmpdir(), 'winterlight-stale-'));
  try {
    const bake = args => spawnSync(process.execPath, ['tools/bake.mjs', ...args, '--out', out], { encoding: 'utf8' });
    const list = bake(['--list']).stdout.trim().split('\n');
    const stale = bake(['--stale', '--manifests-only']);
    assert.equal(stale.status, 0);
    assert.deepEqual(stale.stdout.trim().split('\n'), list);
    const check = bake(['--check', '--variants', list[0]]);
    assert.equal(check.status, 1);
    assert.match(check.stderr, /workflow « Précalcul »/);
  } finally { await rm(out, { recursive: true, force: true }); }
});
