import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { licenseUsage, usableLicense } from '../src/asset-licenses.js';
import { findAssets, remember } from '../tools/ai/assets.mjs';
import { recipeToGlb } from '../src/model-glb.js';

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

test('recherche : un modèle sous licence incompatible n’est pas proposé', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'wl-lic-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const licenses = { libre: 'CC0', signe: 'CC-BY-4.0', reserve: 'CC-BY-NC-4.0' };
  await mkdir(join(dir, 'models'), { recursive: true });
  for (const [stem, license] of Object.entries(licenses)) {
    await writeFile(join(dir, 'models', `banc-${stem}.glb`), recipeToGlb({ id: stem, name: { fr: 'Banc' }, parts: [{ shape: 'box', size: [1, 1, 1], position: [0, 0, 0] }] }));
    await remember(dir, `banc-${stem}.glb`, { name: `Banc ${stem}`, license });
  }
  const { results } = await findAssets(dir, 'banc', { online: false });
  assert.deepEqual(results.map(item => item.id).sort(), ['local:banc-libre.glb', 'local:banc-signe.glb']);
});
