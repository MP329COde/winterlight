import test from 'node:test'; import assert from 'node:assert/strict'; import { entraverser } from '../modele/entraverser.mjs';
const vue = { rayon: (x, y) => [(x - 500) / 1000, (300 - y) / 1000, -1] };
test('une barque large à l’image, ajustée dans l’axe du regard, est tournée en travers à la longueur vue', () => {
  const v = { x: 0, y: 0, z: -10, l: 8, h: .9, p: 1.4, lacet: 90 };
  assert.ok(entraverser(v, { boite: [350, 300, 650, 380], vue, metre: 1 }));
  assert.ok(v.l > 3 && v.l < 3.6, v.l); assert.equal(v.h, .5); assert.equal(v.p, 1); assert.ok(Math.abs(v.lacet - 25) < 1, v.lacet);
});
test('une barque déjà en travers, ou vue de bout, reste comme elle est', () => {
  assert.equal(entraverser({ x: 0, z: -10, l: 3, h: .4, p: 1, lacet: 0 }, { boite: [350, 300, 650, 380], vue, metre: 1 }), false);
  assert.equal(entraverser({ x: 0, z: -10, l: 3, h: .4, p: 1, lacet: 90 }, { boite: [450, 300, 550, 380], vue, metre: 1 }), false);
});
