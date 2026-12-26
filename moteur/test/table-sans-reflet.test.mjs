import test from 'node:test';
import assert from 'node:assert/strict';
import { versGlb } from '../io/glb.mjs';

const lire = b => JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
const piece = (images) => ({ couleur: [148, 101, 69], triangles: [[[0, 0, 0], [1, 0, 0], [0, 0, 1]]], uv: [[[0, 0], [1, 0], [0, 1]]], carte: {}, images });
const images = (plus) => ({ couleur: Buffer.from('abc'), normale: Buffer.from('defg'), orm: Buffer.from('h'), velours: 0, ...plus });

test('un plateau habillé ne renvoie pas de reflet, les autres matières gardent le leur', () => {
  const j = lire(versGlb([{ id: 'table', type: 'table à manger', pieces: [piece(images({ sansReflet: true }))] }, { id: 'chaise', type: 'chaise', pieces: [piece(images({}))] }]));
  assert.equal(j.materials[0].extensions.KHR_materials_specular.specularFactor, 0);
  assert.equal(j.materials[1].extensions, undefined);
  assert.deepEqual(j.extensionsUsed, ['KHR_materials_specular']);
});
test('les extensions de plusieurs matières sont toutes déclarées', () => {
  const j = lire(versGlb([{ id: 'a', type: 'canapé', pieces: [piece(images({ velours: .5 }))] }, { id: 'b', type: 'table basse', pieces: [piece(images({ sansReflet: true }))] }]));
  assert.deepEqual(j.extensionsUsed, ['KHR_materials_sheen', 'KHR_materials_specular']);
});
