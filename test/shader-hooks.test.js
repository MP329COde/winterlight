import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// conifer.js retouche le shader de foliageShading par recherche de texte : si la ligne
// visée change dans surface-detail.js, la neige des rameaux cesserait de s'appliquer sans erreur.
test('la ligne de neige de foliageShading retouchée par conifer.js existe toujours', async () => {
  const line = 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .96), snowMask);';
  assert.ok((await readFile('src/conifer.js', 'utf8')).includes(line));
  assert.ok((await readFile('src/surface-detail.js', 'utf8')).includes(line), 'surface-detail.js a changé : mettre à jour conifer.js');
});
