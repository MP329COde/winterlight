import test from 'node:test';
import assert from 'node:assert/strict';
import { hauteurRive, rivesDeBalcon } from '../inventaire/rives.mjs';
import { cadre, compresser } from '../inventaire/masques.mjs';

// Balustrade inclinée à barreaux espacés, rive claire de 24 px dessous, puis de l'ombre.
const W = 300, H = 200, rive = 24, masque = () => { const b = new Uint8Array(W * H); for (let x = 50; x < 250; x++) { const t = 60 + Math.round((x - 50) * .1); for (let y = t; y < t + 40; y++) if (y < t + 4 || x % 6 < 2) b[y * W + x] = 1; } return compresser(b, W, H); };
const photo = ombre => { const data = new Uint8Array(W * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y - (100 + (x - 50) * .1), v = k < 0 ? 120 : k < rive ? 110 : ombre; data.fill(v, 3 * (y * W + x), 3 * (y * W + x) + 3); } return { width: W, height: H, data }; };

test('la rive d’un balcon se lit sous sa balustrade, jusqu’à l’ombre', () => {
  assert.ok(Math.abs(hauteurRive(masque(), photo(20)) - rive) <= 2); assert.equal(hauteurRive(masque(), photo(110)), null);
  const e = { type: 'balcon', masque: masque() }, avant = cadre(e.masque)[3]; rivesDeBalcon([e, { type: 'garde-corps', masque: masque() }], photo(20)); assert.ok(Math.abs(cadre(e.masque)[3] - avant - rive) <= 3);
  const seul = { type: 'balcon', masque: masque() }; rivesDeBalcon([seul], photo(20)); assert.equal(cadre(seul.masque)[3], avant);
});
