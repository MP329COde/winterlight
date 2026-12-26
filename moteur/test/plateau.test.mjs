import test from 'node:test';
import assert from 'node:assert/strict';
import { plateau } from '../sortie/plateau.mjs';
test('le dessus mat couvre la table native, à son échelle', () => {
  const r = plateau('diningtable', [2, 1.1, 1], [80, 42, 18]), P = r.pieces.flatMap(p => p.triangles.flat()), x = P.map(p => p[0]), z = P.map(p => p[2]);
  assert.ok(Math.abs(Math.max(...x) - 1.903) < 1e-9 && Math.abs(Math.max(...z) - .4615) < 1e-9); assert.ok(Math.abs(r.haut - .836) < 1e-9); assert.ok(r.pieces.every(p => p.rugosite === 1)); assert.ok(r.pieces.length > 1);
  // Les faces du dessus regardent vers le haut.
  for (const [a, b, c] of r.pieces.flatMap(p => p.triangles)) if ([a, b, c].every(p => p[1] > .005)) assert.ok((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0);
});
test('un meuble sans plateau connu ne reçoit rien', () => assert.equal(plateau('sofa2', [1, 1, 1], [1, 2, 3]), null));
