// La couleur d'un meuble se lit sur ses propres pixels : ni ombres, ni reflets gris posés dessus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teinte } from '../inventaire/fusion.mjs';
import { compresser } from '../inventaire/masques.mjs';

const hex = ([r, g, b]) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');

test('la couleur d\u2019un meuble ignore son ombre et les objets gris posés dessus', () => {
  // 400 pixels : 280 de bois (200, 120, 70), 60 de verre gris posé, 60 d'ombre sous le plateau.
  const w = 40, h = 10, n = w * h, bits = new Uint8Array(n).fill(1), data = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const c = i < 280 ? [200, 120, 70] : i < 340 ? [200, 200, 200] : [30, 20, 12];
    data.set(c, 3 * i);
  }
  const masque = compresser(bits, w, h);
  // Sans le filtre, la médiane serait tirée vers l'ombre : elle doit rester celle du bois.
  assert.equal(teinte(masque, { data, width: w, height: h }), hex([200, 120, 70]));
});

test('un meuble tout en ombre garde une couleur lisible', () => {
  const w = 20, h = 10, n = w * h, bits = new Uint8Array(n).fill(1), data = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) data.set([60, 40, 25], 3 * i);
  assert.equal(teinte(compresser(bits, w, h), { data, width: w, height: h }), hex([60, 40, 25]));
});
