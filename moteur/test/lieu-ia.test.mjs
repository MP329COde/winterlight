import test from 'node:test';
import assert from 'node:assert/strict';
import { interrogerLieu, trancherLieu } from '../ia/assister.mjs';

test('seule une réponse unanime qui contredit le détecteur change le lieu', () => {
  const lu = { lieu: 'dehors', confiance: 1 };
  assert.deepEqual(trancherLieu(lu, { id: 'dedans', voix: 2, essais: 2 }), { lieu: 'dedans', confiance: 1, corrige: 'dehors' });
  assert.equal(trancherLieu(lu, { id: 'dedans', voix: 2, essais: 3 }), lu);
  assert.equal(trancherLieu(lu, { id: 'dehors', voix: 2, essais: 2 }), lu);
  assert.equal(trancherLieu(lu, { id: null, voix: 1, essais: 3 }), lu);
});

test('la question du lieu est posée sur la photo et lue par numéro', async () => {
  const vus = [], r = await interrogerLieu(async (q, images) => { vus.push(images); return q.includes('1. inside') ? '1' : '2'; }, 'abc');
  assert.equal(r.id, 'dedans'); assert.deepEqual(vus[0], ['abc']);
});
