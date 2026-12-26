import test from 'node:test'; import assert from 'node:assert/strict'; import { flammeches } from '../inventaire/fusion.mjs'; import { compresser } from '../inventaire/masques.mjs';
const w = 200, h = 200, el = (type, a, b, c, d) => { const t = new Uint8Array(w * h); for (let y = b; y < d; y++) t.fill(1, y * w + a, y * w + c); return { type, masque: compresser(t, w, h) }; };
test('les flammes de bougies disparaissent, le feu de l’âtre reste seul, un feu de camp reste', () => {
  const bougie = el('bougie', 100, 50, 104, 80), surBougie = el('flammes', 101, 50, 103, 56), atre = el('cheminée', 0, 100, 60, 190), grand = el('flammes', 10, 140, 40, 170), langue = el('flammes', 42, 150, 46, 156), camp = el('flammes', 150, 150, 180, 180), eclat = el('flammes', 180, 20, 182, 23);
  const r = flammeches([bougie, surBougie, atre, grand, langue, camp, eclat]); assert.equal(r.length, 3); assert.ok([surBougie, langue, eclat].every(x => r.includes(x))); assert.ok(!r.includes(grand) && !r.includes(camp));
});
