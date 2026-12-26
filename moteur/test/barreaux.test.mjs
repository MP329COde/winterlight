import test from 'node:test'; import assert from 'node:assert/strict'; import { barreaux } from '../modele/lineaires.mjs';
const W = 200, H = 200, vue = { pixel: ([x, y]) => [100 + x * 100, 100 - y * 100] };
const photo = dessin => { const data = new Uint8Array(W * H * 3); for (let v = 0; v < H; v++) for (let x = 0; x < W; x++) data.fill(dessin(x, v), 3 * (v * W + x), 3 * (v * W + x) + 3); return { data, width: W, height: H }; };
// Baie : x de -.8 à .8 (pixels 20 à 180), y de .2 à 1.8 (pixels 180 à 20 avec y − 1).
const lire = d => barreaux({ photo: photo(d), forme: { a: -.8, b: .8, bas: .2, haut: 1.8 }, axe: 2, valeur: -1, vue, bits: new Uint8Array(W * H).fill(1), W, H });
test('les petits bois sont lus en parts égales : deux montants, une traverse', () => {
  const r = lire((x, v) => [73, 127].some(c => Math.abs(x - c) < 2) || Math.abs(v - 100) < 2 ? 40 : 210);
  assert.equal(r.montants.length, 2); assert.equal(r.traverses.length, 1); assert.ok(Math.abs(r.montants[0] + .267) < .04 && Math.abs(r.traverses[0] - 1) < .04, JSON.stringify(r));
});
test('une vitre nue, ou un tronc isolé vu au travers, ne donne aucune barre', () => {
  for (const d of [() => 210, x => Math.abs(x - 61) < 3 ? 40 : 210]) { const r = lire(d); assert.deepEqual([r.montants, r.traverses], [[], []]); }
});
