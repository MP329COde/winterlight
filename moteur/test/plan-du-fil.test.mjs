import test from 'node:test'; import assert from 'node:assert/strict'; import { planDuFil } from '../modele/lineaires.mjs';
test('un fil sans support n’est pas posé sur un plan vu par la tranche', () => assert.equal(planDuFil(0, [.2, -.1, -1]), 2));
test('un fil le long d’un côté bien vu garde son plan', () => { assert.equal(planDuFil(0, [-1.4, 0, -1]), 0); assert.equal(planDuFil(2, [.1, 0, -1]), 2); });
