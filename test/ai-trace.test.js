import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planFromShapes, shapesFromPlan, wallOutline } from '../src/ai/trace.js';

test('un mur tracé dans n’importe quel ordre repart du pied gauche et finit au pied droit', () => {
  assert.deepEqual(wallOutline([[500, 300], [700, 700], [300, 400], [700, 400], [300, 700]]), [[300, 700], [300, 400], [500, 300], [700, 400], [700, 700]]);
});

test('les formes deviennent un plan de relevé, et le plan redevient des formes', () => {
  const plan = planFromShapes([
    { kind: 'volume', points: [[200, 800], [200, 400], [600, 400], [600, 800]] },
    { kind: 'roof', points: [[180, 400], [400, 250], [620, 400]] },
    { kind: 'door', points: [[300, 800], [300, 600], [360, 600], [360, 800]] },
    { kind: 'deck', points: [[150, 790], [650, 850]] },
    { kind: 'stairs', points: [[350, 790], [450, 860]] },
    { kind: 'tree', points: [[50, 300], [150, 800]] },
    { kind: 'tree', decorated: true, points: [[700, 500], [760, 800]] }
  ], { sky: 'night', forest: false });
  assert.equal(plan.sky, 'night');
  assert.equal(plan.forest, false);
  assert.equal(plan.windows[0].type, 'door');
  assert.deepEqual(plan.decks[0].stairs, [350, 450]);
  assert.equal(plan.trees.length, 1);
  assert.deepEqual(plan.decorated, [[700, 500, 760, 800]]);
  const again = planFromShapes(shapesFromPlan(plan), { sky: 'night', forest: false });
  assert.deepEqual(again, plan);
});

test('sans mur, la construction est refusée avec une consigne', () => {
  assert.throws(() => planFromShapes([{ kind: 'roof', points: [[0, 0], [1, 0], [1, 1]] }]), /mur/);
});
