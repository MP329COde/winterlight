import test from 'node:test';
import assert from 'node:assert/strict';
import { charpenteDeToit } from '../modele/chevrons-toit.mjs';

const toit = [[0, 3, 0], [3, 3, 0], [3, 3, 6], [0, 3, 6]];

test('les chevrons traversent le pan dans son sens court, sous sa face', () => {
  const r = charpenteDeToit(toit, []), p = r.chevrons.flat();
  assert.ok(r.chevrons.length > 0);
  assert.ok(p.every(q => q[1] < 3.01 && q[1] > 2.8));
  assert.ok(Math.max(...p.map(q => q[0])) - Math.min(...p.map(q => q[0])) > 2.9);
  assert.equal(r.sabliere.length, 0);
});

test('une sablière relie deux poteaux qui montent au toit, pas un poteau bas', () => {
  const hauts = [{ x: .2, z: 1, haut: 3.2 }, { x: 2.8, z: 1.4, haut: 2.9 }];
  assert.ok(charpenteDeToit(toit, hauts).sabliere.length > 0);
  assert.equal(charpenteDeToit(toit, [hauts[0], { x: 2.8, z: 1.4, haut: 1 }]).sabliere.length, 0);
});
