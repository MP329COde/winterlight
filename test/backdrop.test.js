import test from 'node:test';
import assert from 'node:assert/strict';
import { isBackdrop } from '../src/editor/backdrop.js';

test('un tapis se sélectionne d’un clic, malgré sa taille de sol', () => {
  assert.equal(isBackdrop('rug', [3.2, .03, 2.6]), false);
  assert.equal(isBackdrop('rug/oval', [3.2, .03, 2.6]), false);
});
