import test from 'node:test';
import assert from 'node:assert/strict';
import { isBackdrop } from '../src/editor/backdrop.js';
import { describeChange } from '../src/editor/describe-change.js';

test('un clic ne prend ni le sol ni les murs', () => {
  assert.ok(isBackdrop('floor'));
  assert.ok(isBackdrop('wall-left/2'));
  assert.ok(isBackdrop('reference:lounge/0/3', [6, .1, 5]));
  assert.ok(!isBackdrop('rug', [2, .02, 1.5]));
  assert.ok(!isBackdrop('fireplace', [2.4, 3, 1]));
});

test('annuler dit ce qui a été défait', () => {
  const doc = elements => ({ elements });
  const gift = { id: 'cadeau', name: 'Cadeau 1', position: [0, 0, 0] };
  assert.match(describeChange(doc([]), doc([gift])), /ajout.*Cadeau 1/);
  assert.match(describeChange(doc([gift]), doc([])), /suppression.*Cadeau 1/);
  assert.match(describeChange(doc([gift]), doc([{ ...gift, position: [1, 0, 0] }])), /modification.*Cadeau 1/);
});
