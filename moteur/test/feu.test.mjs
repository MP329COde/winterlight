import test from 'node:test';
import assert from 'node:assert/strict';
import { vasquesSansFlammes } from '../inventaire/feu.mjs';
import { aire, cadre, compresser } from '../inventaire/masques.mjs';

const W = 100, H = 100, rect = (...l) => { const m = new Uint8Array(W * H); for (const [a, b, c, d] of l) for (let y = b; y < d; y++) m.fill(1, y * W + a, y * W + c); return compresser(m, W, H); };
test('la vasque d’un brasero est séparée de ses flammes', () => { const b = { type: 'brasero', masque: rect([45, 20, 55, 40], [30, 40, 70, 55], [45, 55, 55, 70]) }, f = { type: 'flammes', masque: rect([46, 20, 54, 45]) }; vasquesSansFlammes([b, f]); const [x0, y0, x1, y1] = cadre(b.masque); assert.deepEqual([x0, y0, y1 >= 69], [30, 40, true]); assert.ok(x1 >= 69); assert.equal(b.aire, aire(b.masque)); });
test('sans flammes devant lui, un brasero ne change pas', () => { const m = rect([30, 40, 70, 70]), b = { type: 'brasero', masque: m }; vasquesSansFlammes([b, { type: 'flammes', masque: rect([0, 0, 10, 10]) }]); assert.equal(b.masque, m); });
