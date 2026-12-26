import test from 'node:test';
import assert from 'node:assert/strict';
import { lacLointain, riveLointaine } from '../modele/collines.mjs';
const W = 120, H = 80, vue = { rayon: (u, v) => [(u - W / 2) / 100, (H / 2 - v) / 100, -1] };
const zone = (f) => Uint8Array.from({ length: W * H }, (_, i) => f(i % W, Math.floor(i / W)) ? 1 : 0);
test('la rive lointaine est lue au bout du lac', () => {
  const data = new Uint8Array(W * H * 3).fill(180), r = riveLointaine({ vue, eau: zone((u, v) => v >= 42), proche: zone(() => false), photo: { data }, W, H });
  assert.ok(r.t < -.015 && r.t > -.021); assert.deepEqual(r.couleur, [180, 180, 180]);
});
test('un lac dont le bout est caché ne dit rien', () => {
  assert.equal(riveLointaine({ vue, eau: zone((u, v) => v >= 42), proche: zone((u, v) => v < 42), photo: null, W, H }), null);
  assert.equal(riveLointaine({ vue, eau: zone(() => false), proche: zone(() => false), photo: null, W, H }), null);
});
test('la bande relie la glace au pied des collines', () => {
  const t = lacLointain([[-5, 3, -50], [0, 3, -50], [5, 3, -50]], { de: 40, y: 0, a: 47, haut: .4 }); assert.equal(t.length, 4);
  for (const p of t.flat()) { const h = Math.hypot(p[0], p[2]); assert.ok(Math.abs(p[1] ? h - 47 : h - 40) < 1e-6); }
  for (const [a, b, c] of t) assert.ok((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0, 'face vers le haut');
});
