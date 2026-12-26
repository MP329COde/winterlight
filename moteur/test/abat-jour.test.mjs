import test from 'node:test'; import assert from 'node:assert/strict';
import { abatJour, suspendre } from '../sortie/abat-jour.mjs';
const masque = l => ({ w: 100, h: 100, plages: l.flatMap((n, y) => [y * 100 + 50 - (n >> 1), n]) }), cable = Array(40).fill(3);
test('un abat-jour qui se resserre en bas est fermé, une cloche ne l’est pas', () => {
  const globe = abatJour(masque([...cable, 8, 16, 24, 30, 34, 36, 38, 38, 38, 36, 34, 30, 24, 16])); assert.ok(globe && Math.abs(globe.cable - 41 / 38) < .06 && Math.abs(globe.haut - 13 / 38) < .06, JSON.stringify(globe)); assert.equal(globe.profil.length, 9);
  assert.equal(abatJour(masque([...cable, 8, 12, 16, 20, 24, 28, 32, 34, 36, 38, 40, 42])), null); assert.equal(abatJour(masque(Array(60).fill(4))), null, 'un simple câble');
});
test('la suspension tient dans sa boîte et montre son ampoule', () => {
  const p = suspendre({ l: .5, couleur: [150, 100, 60] }, abatJour(masque([...cable, 8, 16, 24, 30, 34, 36, 38, 38, 38, 36, 34, 30, 24, 16]))), q = p.flatMap(x => x.triangles).flat(); assert.ok(q.every(v => v[1] > -.02 && v[1] < .8 && Math.hypot(v[0], v[2]) < .27)); assert.equal(p.at(-1).emission, 1); assert.ok(q.flat().every(Number.isFinite));
});
