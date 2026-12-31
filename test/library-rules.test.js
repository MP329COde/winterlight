import assert from 'node:assert/strict';
import test from 'node:test';
import { gltfProblems, textProblems } from '../tools/library-rules.mjs';

test('fichiers partagés : textes sans lien ni donnée personnelle, glTF sans ressource externe', () => {
  assert.deepEqual(textProblems('Nom', 'Veillée', 80), []);
  assert.equal(textProblems('Nom', 'voir www.exemple.com', 80).length, 1);
  assert.equal(textProblems('Auteur', 'moi@exemple.fr', 60).length > 0, true);
  assert.equal(gltfProblems('a.gltf', { images: [{ uri: 'https://exemple.com/x.png' }] }).length, 1);
  assert.equal(gltfProblems('a.gltf', { buffers: [{ uri: 'x.bin' }] }).length, 0);
});
