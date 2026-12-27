import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FABRIQUES } from '../modele/fabriques/index.mjs';
import { boiteDe } from '../modele/formes.mjs';

test('un passant a une tête, un manteau et des jambes dans sa boîte, posés au sol', () => {
  const pieces = FABRIQUES.personne({ l: .55, h: 1.7, p: .35, couleur: [110, 40, 30] });
  assert.equal(pieces.length, 3);
  const { min, max } = boiteDe(pieces.flatMap(q => q.triangles));
  assert.ok(Math.abs(min[1]) < .01 && Math.abs(max[1] - 1.7) < .05, `hauteur ${min[1]} ${max[1]}`);
  assert.ok(max[0] - min[0] < .66 && max[2] - min[2] <= .36, `${max[0] - min[0]} × ${max[2] - min[2]}`);
});
