import test from 'node:test';
import assert from 'node:assert/strict';
import { champAProposer } from '../mesures/doute-champ.mjs';

test('la question ne se pose que si les réseaux sont d’accord entre eux et pas avec les arêtes', () => {
  const reseaux = [{ champ: 46.4 }, { champ: 46.9 }];
  assert.equal(champAProposer({ champ: 55.3 }, reseaux), 46.7);
  assert.equal(champAProposer({ champ: 48 }, reseaux), null);
  assert.equal(champAProposer({ champ: 55.3 }, [{ champ: 49 }, { champ: 66.8 }]), null);
  assert.equal(champAProposer({ champ: 55.3 }, [{ champ: 46.4 }]), null);
});
