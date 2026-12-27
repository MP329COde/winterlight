import test from 'node:test'; import assert from 'node:assert/strict'; import { ampoulesSeparees, chapelets } from '../modele/chapelet.mjs'; import { compresser } from '../inventaire/masques.mjs'; import { reglerChapelet } from '../sortie/ampoules.mjs';
const w = 600, h = 200, dessiner = l => { const bits = new Uint8Array(w * h); for (const [u, v, r] of l) for (let y = v - r; y <= v + r; y++) for (let x = u - r; x <= u + r; x++) if (Math.hypot(x - u, y - v) <= r) bits[y * w + x] = 1; return compresser(bits, w, h); };
test('des ampoules séparées donnent un fil de bout en bout', () => {
  const masque = dessiner(Array.from({ length: 18 }, (_, i) => [20 + 32 * i, 60 + Math.round(20 * Math.sin(i / 3)), 6])), a = ampoulesSeparees(masque), [f] = chapelets(masque);
  assert.equal(a.points.length, 18); assert.ok(f.points[0][0] < 25); assert.ok(f.points.at(-1)[0] > 555);
});
test('une guirlande d’un seul tenant garde son tracé habituel', () => assert.deepEqual(chapelets(dessiner(Array.from({ length: 200 }, (_, i) => [20 + 2 * i, 100, 5]))), []));
test('la densité suit le nombre d’ampoules comptées', () => assert.equal(reglerChapelet(37, 8).density, 4.5));
