import test from 'node:test';
import assert from 'node:assert/strict';
import { segmentScore, snapPath } from '../src/ai/snap.js';
import { asPoints, loupeItems, movePoints } from '../src/ai/drawing.js';

// Rectangle clair sur fond sombre, de (200,200) à (600,700).
const image = { width: 1000, height: 1000, data: new Uint8Array(1e6) };
for (let y = 200; y < 700; y++) image.data.fill(220, y * 1000 + 200, y * 1000 + 600);

test('l’aimant ramène les points sur les bords et mesure chaque trait', () => {
  const drawn = [[209, 192], [591, 208], [608, 691], [192, 709]];
  const snapped = snapPath(image, drawn);
  [[200, 200], [600, 200], [600, 700], [200, 700]].forEach((corner, i) => assert.ok(Math.hypot(snapped[i][0] - corner[0], snapped[i][1] - corner[1]) <= 4, String(snapped[i])));
  assert.ok(segmentScore(image, [200, 200], [600, 200]).on > .9);
  assert.ok(segmentScore(image, [200, 450], [600, 450]).on < .1);
});

test('chaque point a un nom et se corrige seul', () => {
  const plan = asPoints({ volumes: [{ name: 'A', outline: [[1, 2], [3, 4], [5, 6]] }], windows: [{ box: [10, 20, 30, 40] }] });
  assert.equal(plan.windows[0].points.length, 4);
  const { plan: moved, missed } = movePoints(plan, [{ id: 'v1.2', to: [9, 9] }, { id: 'V7.1', to: [0, 0] }]);
  assert.deepEqual(moved.volumes[0].outline[1], [9, 9]);
  assert.deepEqual(missed, ['V7.1']);
  assert.equal(loupeItems(moved).length, 7);
});
