import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleBlender } from '../tools/blender-routes.mjs';

test('l’aller-retour Blender laisse à l’atelier 3D ses propres routes', async () => {
  for (const path of ['/__editor/blender', '/__editor/blender/open', '/__editor/blender/build']) {
    const taken = await handleBlender({ method: 'POST' }, {}, new URL(path, 'http://localhost'), { dir: '.', send() { assert.fail(path); } });
    assert.equal(taken, false, path);
  }
});
