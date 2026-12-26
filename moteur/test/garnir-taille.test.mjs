// Un coussin placé pour une boîte vue grande ne doit pas rester petit : la taille vue compte dans le choix de l'essai.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caler } from '../modele/garnir.mjs';

test('caler : un coussin vu grand ne reste pas au plus petit gabarit', () => {
  const s = { x: 0, y: 0, z: -2, l: 1.6, h: .9, p: .6, lacet: 0 }, metre = 1, avant = -.14 * s.p;
  const depart = { x: 0, y: .47 * s.h, z: -2 + .1, l: .42, h: .36, p: .14, lacet: 0 };
  const projeter = ([x, y, z]) => [500 + x * 400, 500 - (y - .5) * 400 - (z + 2) * 40];
  const petit = caler(s, depart, [440, 470, 520, 520], projeter, metre, avant, []);
  const grand = caler(s, depart, [380, 430, 580, 580], projeter, metre, avant, []);
  assert.ok(grand.l > petit.l, `l grand ${grand.l} doit dépasser l petit ${petit.l}`);
});
