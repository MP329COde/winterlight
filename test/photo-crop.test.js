import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverCrop } from '../src/personal.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('recadrage cover : photo plus large que le cadre, centrée par défaut', () => {
  const { repeat, offset } = coverCrop(2, 1);
  close(repeat[0], .5); close(repeat[1], 1); close(offset[0], .25); close(offset[1], 0);
});

test('zoom et position restent dans la photo', () => {
  const { repeat, offset } = coverCrop(1, 1, { zoom: 2, x: 1, y: -1 });
  close(repeat[0], .5); close(offset[0], .5); close(offset[1], 0);
  const wild = coverCrop(1, 1, { zoom: .2, x: 9 });
  close(wild.repeat[0], 1); close(wild.offset[0], 0);
});
