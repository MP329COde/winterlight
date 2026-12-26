import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { licenseUsage, usableLicense } from '../src/asset-licenses.js';
import { browseAssets, findAssets, useAsset } from '../tools/ai/assets.mjs';

test('licences : domaine public, attribution, incompatibles et inconnues', () => {
  const cases = {
    libre: ['CC0', 'CC0 (Poly Haven)', 'CC0-1.0', 'Public Domain', 'Unlicense'],
    attribution: ['CC-BY-4.0', 'CC BY 3.0', 'Creative Commons Attribution', 'MIT', 'Apache 2.0', 'CC-BY-4.0 ou CC0-1.0'.replace(' ou CC0-1.0', '')],
    restricted: ['CC-BY-NC-4.0', 'CC BY-SA 4.0', 'CC-BY-ND', 'CC BY NC SA', 'GPL-3.0', 'Editorial use only', 'Royalty Free', 'Non commercial'],
    unknown: ['', 'non précisée', 'Voir le site', null]
  };
  for (const [usage, values] of Object.entries(cases))
    for (const value of values) assert.equal(licenseUsage(value), usage, `${value}`);
  assert.equal(usableLicense('CC-BY-4.0'), true);
  assert.equal(usableLicense('CC-BY-NC-4.0'), false);
});

test('catalogue personnel : filtré par licence, et un modèle incompatible n’est pas téléchargé', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'wl-lic-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const libraries = ['https://models.test/catalogue.json'];
  const names = { 'CC0': 'Banc libre', 'CC-BY-4.0': 'Banc signé', 'CC-BY-NC-4.0': 'Banc réservé', '': 'Banc muet' };
  const assets = Object.entries(names).map(([license, name], i) => ({ name: `${name} bench`, url: `b${i}.glb`, license: license || undefined }));
  let downloads = 0;
  const fetcher = async url => String(url).endsWith('.json')
    ? { ok: true, json: async () => ({ assets }) }
    : (/\.glb$/.test(String(url)) && downloads++, { ok: true, json: async () => [], arrayBuffer: async () => new ArrayBuffer(0) });
  const options = { fetcher, libraries, source: 'custom' };

  const compatible = await browseAssets(dir, options);
  assert.deepEqual(compatible.items.map(item => item.usage), ['libre', 'attribution']);
  assert.equal(compatible.hidden, 2);
  assert.equal((await browseAssets(dir, { ...options, license: 'libre' })).total, 1);
  const all = await browseAssets(dir, { ...options, license: 'all' });
  assert.equal(all.total, 4);

  const found = await findAssets(dir, 'bench', { fetcher, libraries });
  assert.ok(found.results.length > 0 && found.results.every(item => item.usage === 'libre' || item.usage === 'attribution'));
  const reserved = all.items.find(item => item.usage === 'restricted');
  await assert.rejects(useAsset(dir, reserved.id, { fetcher, libraries }), /incompatible/);
  assert.equal(downloads, 0);
});
