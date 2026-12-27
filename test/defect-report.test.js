import test from 'node:test';
import assert from 'node:assert/strict';
import { patchElements } from '../src/editor/defect-report.js';

test('une correction retire les visés, ajoute les nouveaux sans écraser les retouches', () => {
  const doc = [{ id: 'banc-1' }, { id: 'luge-1' }, { id: 'ajout-perso' }];
  const out = patchElements(doc, { retirer: ['luge-1'], ajouter: [{ id: 'luge-1' }, { id: 'banc-1' }] }, 'ab');
  assert.deepEqual(out.map(item => item.id), ['banc-1', 'ajout-perso', 'luge-1', 'banc-1-ab']);
});
