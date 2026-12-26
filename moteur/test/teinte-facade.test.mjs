// Une façade prend la teinte de ses parties éclairées, pas la médiane de toute sa surface (l'ombre la rendait noirâtre).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teinteCellules } from '../modele/exterieur.mjs';

test('la teinte d une façade vient de sa moitié la plus claire', () => {
  // 4 pixels : deux dans l'ombre (30), deux éclairés (200 et 220) : la moitié claire donne 220 (médiane haute).
  const data = new Uint8Array([30, 20, 10, 30, 20, 10, 200, 150, 100, 220, 170, 120]);
  const photo = { width: 4, height: 1, data };
  const pixels = [[0, 0], [1, 0], [2, 0], [3, 0]];
  assert.deepEqual(teinteCellules(photo, pixels), [220, 170, 120]);
});

test('sans pixel, pas de teinte', () => {
  assert.equal(teinteCellules({ width: 1, height: 1, data: new Uint8Array(3) }, []), null);
});
