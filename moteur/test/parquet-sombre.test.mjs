import test from 'node:test'; import assert from 'node:assert/strict'; import { matiere } from '../sortie/scene.mjs';
test('un parquet sombre reste en bois, un carrelage gris-brun reste lisse', () => {
  assert.equal(matiere('sol', [88, 54, 31], true)[0], 'planks'); assert.equal(matiere('sol', [128, 112, 96], true)[0], 'plaster');
});
