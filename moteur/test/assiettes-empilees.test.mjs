import test from 'node:test'; import assert from 'node:assert/strict'; import { dresser } from '../modele/dresser.mjs';
const objet = (id, type, x, z, l, y = .5, h = .02) => ({ id, type, volume: { x, y, z, l, p: l, h }, pieces: [{ triangles: [[[x, y, z], [x + l / 2, y, z], [x, y + h, z]]] }] });
test('une petite assiette au même endroit qu\'une grande se pose dessus', () => {
  const o = [{ id: 't', type: 'table à manger', volume: { x: 0, y: 0, z: -3, l: 1, p: 2, h: .5 }, pieces: [] }, objet('a', 'assiette', 0, -3, .3), objet('b', 'assiette', .02, -3, .2), objet('c', 'assiette', .3, -3.5, .2), objet('d', 'tasse', -.3, -2.6, .08)];
  dresser(o, { metre: .5 });
  assert.ok(Math.abs(o[2].volume.y - (o[1].volume.y + o[1].volume.h)) < 1e-9); assert.ok(Math.abs(o[3].volume.y - .5) < 1e-9);
});
