import test from 'node:test';
import assert from 'node:assert/strict';
import { ceilingFor } from '../src/editor/photo-ceiling.js';
import { manquants } from '../moteur/io/signalement.mjs';
import { createSceneData, validateSceneData } from '../src/scene-data.js';

const wall = (id, points) => ({ id, type: 'wall', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], params: { points } });

test('un plafond est proposé au sommet des murs, et il est valide', () => {
  const walls = [wall('mur-1', [[-2, 0, -2], [2, 0, -2], [2, 2.6, -2], [-2, 2.6, -2]]), wall('mur-2', [[-2, 0, -2], [-2, 0, 1], [-2, 2.6, 1]])];
  const roof = ceilingFor(walls);
  assert.equal(roof.params.points[0][1], 2.6);
  const doc = createSceneData({ id: 'essai', base: 'empty', label: 'essai' });
  doc.elements.push({ rotation: [0, 0, 0], scale: [1, 1, 1], ...roof });
  assert.equal(validateSceneData(doc).elements.length, 1);
  assert.equal(ceilingFor([...walls, roof]), null);
  assert.equal(ceilingFor([walls[0]]), null);
});

test('les éléments absents de la scène sont listés avec leur cadre', () => {
  const inventory = [{ id: 'lampe-1', type: 'lampe', aire: 2, boite: [100, 100, 200, 300] }, { id: 'table-1', type: 'table', aire: 8, boite: [0, 0, 500, 500] }];
  const missing = manquants(inventory, ['table-1-pied']);
  assert.deepEqual(missing.map(item => item.id), ['lampe-1']);
  assert.deepEqual(missing[0].points[0], [.1, .1]);
});
