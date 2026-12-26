import test from 'node:test';
import assert from 'node:assert/strict';
import { ramener } from '../sortie/scene.mjs';

test('un tracé projeté très loin est rapproché le long du regard, un tracé proche ne bouge pas', () => {
  const proche = [[0, 2, -5], [3, 2, -6]]; assert.equal(ramener(proche, [0, 1.6, 0]), proche);
  const [a, b] = ramener([[0, 1.6, -300], [0, -158.4, -300]], [0, 1.6, 0]);
  assert.ok(Math.hypot(a[0], a[1] - 1.6, a[2]) <= 60 && Math.hypot(b[0], b[1] - 1.6, b[2]) <= 60.001);
  assert.ok(Math.abs((b[1] - 1.6) / b[2] - (-160) / -300) < 1e-9);
});
