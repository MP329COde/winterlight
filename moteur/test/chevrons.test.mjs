import test from 'node:test'; import assert from 'node:assert/strict'; import { axeDuMasque, chevron, toucher } from '../modele/chevrons.mjs'; import { compresser } from '../inventaire/masques.mjs';
// Caméra à (0, 1, 0), regard −z.
const W = 1000, H = 600, vue = { rayon: (x, y) => [(x - 500) / 1000, (300 - y) / 1000, -1], pixel: p => [500 + p[0] / -p[2] * 1000, 300 - (p[1] - 1) / -p[2] * 1000] };
const bande = (a, b, large) => { const bits = new Uint8Array(W * H), d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...d); for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const t = ((u + .5 - a[0]) * d[0] + (v + .5 - a[1]) * d[1]) / L, c = (-(u + .5 - a[0]) * d[1] + (v + .5 - a[1]) * d[0]) / L; if (t >= 0 && t <= L && Math.abs(c) <= large / 2) bits[v * W + u] = 1; } return compresser(bits, W, H); };
const salle = { haut: 3, etendue: [[-3, 3], [0, 3], [-6, 1]] };

test('une poutre en biais devient une barre inclinée qui retombe sur sa silhouette', () => {
  const c = chevron({ masque: bande([250, 250], [450, 40], 16), vue, ...salle });
  assert.ok(c);
  const P = c.bouts.map(p => vue.pixel(p)).sort((p, q) => p[0] - q[0]);
  assert.ok(Math.hypot(P[0][0] - 250, P[0][1] - 250) < 6 && Math.hypot(P[1][0] - 450, P[1][1] - 40) < 6, JSON.stringify(P));
  assert.ok(Math.abs(c.bouts[0][1] - c.bouts[1][1]) > .5, 'elle est inclinée');
  for (const p of c.triangles.flat()) assert.ok(p[1] < 3.15 && p[2] > -6.15 && Math.abs(p[0]) < 3.15, 'dans la pièce');
});
test('un masque trapu n’est pas un chevron', () => { assert.equal(chevron({ masque: bande([200, 200], [260, 200], 40), vue, ...salle }), null); assert.equal(axeDuMasque(compresser(new Uint8Array(W * H), W, H)), null); });
test('le regard s’arrête à la première face : plafond, mur du fond ou côté', () => {
  assert.equal(toucher([0, 1, -1], salle), 2); assert.equal(toucher([0, 0, -1], salle), 6); assert.equal(toucher([-1, 0, -1], salle), 3);
});
