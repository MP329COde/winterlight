import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TextureLibrary, generators, wrapPbr } from '../src/textures.js';
import { registry } from '../src/texture-noise.js';
import { LEATHER } from '../src/material-recipes.js';
import { finishPixels } from '../src/finishes.js';

test('registre : deux matières de même nom sont refusées', () => {
  assert.throws(() => registry({ pierre: 1 }, { pierre: 2 }), /pierre/);
  assert.deepEqual(registry({ a: 1 }, { b: 2 }), { a: 1, b: 2 });
});

test('cuir : déterministe, raccordable, avec occlusion rangée dans la carte de rugosité', () => {
  const first = generators.leather(128, {}), again = generators.leather(128, {});
  assert.deepEqual(first.rough, again.rough);
  assert.equal(first.occlusion, true);
  const channel = c => first.rough.filter((_, i) => i % 4 === c);
  assert.ok(new Set(channel(0)).size > 8, 'occlusion unie');
  assert.notDeepEqual(channel(0), channel(1));
  const cells = LEATHER.cells(512);
  for (const [u, v] of [[0, .3], [.7, 0]]) {
    const a = LEATHER.sample(u, v, cells), b = LEATHER.sample(u + (u ? 0 : 1), v + (v ? 0 : 1), cells);
    assert.ok(Math.abs(a.height - b.height) < 1e-9 && Math.abs(a.tone - b.tone) < 1e-9, 'raccord');
  }
});

test('occlusion : branchée sur aoMap sans texture supplémentaire, absente en qualité basse', () => {
  const set = wrapPbr(generators.leather(64, {}));
  assert.equal(set.aoMap, set.roughnessMap);
  assert.equal(wrapPbr(generators.plaster(64, {})).aoMap, undefined);
  assert.equal(new TextureLibrary('low').pbr('leather').aoMap, undefined);
  assert.ok(new TextureLibrary('medium').pbr('leather').aoMap);
});

test('cuir des pièces exportées : même recette, relief réel', () => {
  const { color, normal } = finishPixels('leather');
  assert.ok(new Set(color).size > 8 && new Set(normal).size > 8);
});
