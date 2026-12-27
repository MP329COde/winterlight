import test from 'node:test'; import assert from 'node:assert/strict'; import { joindrePlancher } from '../modele/joindre-plancher.mjs';
const sol = [[-1, 2], [1, 2], [1, 4], [-1, 4]];
test('le plancher rejoint le mur qu’il longe et le garde-corps du fond', () => {
  const c = joindrePlancher(sol, [{ valeur: -1.3, long: [-5, -1] }], [{ valeur: -4.4, long: [-1, 1] }], 1);
  assert.deepEqual([...c].sort(), [[-1.3, 2], [1, 2], [1, 4.4], [-1.3, 4.4]].sort());
});
test('un mur ou un garde-corps lointain, ou qui ne longe pas le plancher, ne le tire pas', () => {
  assert.equal(joindrePlancher(sol, [{ valeur: -3, long: [-5, -1] }, { valeur: -1.3, long: [-12, -9] }], [{ valeur: -7, long: [-1, 1] }, { valeur: -4.4, long: [3, 5] }], 1), sol);
});
