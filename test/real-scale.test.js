import test from 'node:test';
import assert from 'node:assert/strict';
import { insertScale } from '../src/real-scale.js';

const doc = (base, elements = []) => ({ base, elements });

test('taille réelle à la pose : dehors oui, dans les pièces de l’application non', () => {
  assert.equal(insertScale(doc('forest'), 'door'), .68);
  assert.equal(insertScale(doc('fireplace'), 'door'), 1);
  assert.equal(insertScale(doc('cabin', [{ type: 'customhouse' }]), 'furniture', { item: 'chair' }), .68);
  assert.equal(insertScale(doc('empty'), 'snowman'), 1);
});
