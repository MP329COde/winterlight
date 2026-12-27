import test from 'node:test';
import assert from 'node:assert/strict';
import { vantaux } from '../modele/baie-vue.mjs';

test('une imposte dans la largeur d’un grand vantail ne compte pas, deux vantaux voisins restent', () => {
  const v = (id, ...boite) => ({ id, boite });
  assert.deepEqual(vantaux([v('c', 584, 0, 930, 984), v('a', 152, 126, 284, 758), v('b', 320, 50, 542, 839), v('imposte', 872, 0, 932, 317)]).map(e => e.id), ['a', 'b', 'c']);
});
