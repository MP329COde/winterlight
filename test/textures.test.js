import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recipeToGlb } from '../src/model-glb.js';
import { createTexture, recipeTextures } from '../tools/textures.mjs';
import { parseGlb } from '../tools/ai/glb.mjs';

test('texture photo livrée et texture fabriquée écrites dans le .glb', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wl-tex-'));
  await createTexture(dir, { name: 'plaid-rouge', pattern: 'plaid', colors: ['#7a1f1f', '#d9c9a8'] });
  const recipe = { id: 'essai', name: { fr: 'Essai' }, parts: [
    { shape: 'box', size: [1, 1, 1], texture: 'planks' }, { shape: 'box', size: [1, 1, 1], position: [2, 0, 0], texture: 'plaid-rouge' }] };
  const { json } = parseGlb(recipeToGlb(recipe, { textures: await recipeTextures(dir, recipe) }));
  assert.deepEqual(json.images.map(image => image.mimeType).sort(), ['image/png', 'image/webp', 'image/webp', 'image/webp']);
  assert.ok(json.extensionsUsed.includes('EXT_texture_webp'));
  assert.ok(json.materials.every(material => material.pbrMetallicRoughness.baseColorTexture));
  await assert.rejects(recipeTextures(dir, { parts: [{ texture: 'absente' }] }), /find_texture/);
});
