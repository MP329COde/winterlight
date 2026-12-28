import test from 'node:test';
import assert from 'node:assert/strict';
import { relireSapins } from '../inventaire/sapins.mjs';
import { compresser } from '../inventaire/masques.mjs';

const w = 20, h = 10, data = new Uint8Array(3 * w * h);
for (let i = 0; i < w * h; i++) data.set(i % w < 10 ? [100, 110, 125] : [90, 60, 20], 3 * i);
const masque = gauche => compresser(Uint8Array.from({ length: w * h }, (_, i) => +((i % w < 10) === gauche)), w, h);
const inventaire = { elements: [{ id: 'a', type: 'sapin décoré' }, { id: 'b', type: 'sapin décoré' }], masques: { a: masque(true), b: masque(false) } };

test('un sapin froid et sans point allumé est un conifère ; un sapin chaud reste décoré', () => {
  const r = relireSapins(inventaire, { width: w, height: h, data });
  assert.deepEqual(r.elements.map(e => e.type), ['conifère', 'sapin décoré']);
  assert.equal(relireSapins(inventaire, null), inventaire);
});
