import test from 'node:test';
import assert from 'node:assert/strict';
import { cielCouvert, neigeDeJour } from '../sortie/lumiere.mjs';

const neige = couleur => ({ elements: [{ type: 'neige au sol', couleur, aire: 10 }] });

test('sans ciel, une neige très claire signale le plein jour, une neige bleutée et sombre non', () => {
  assert.equal(neigeDeJour(neige('#beccdc')), true);
  for (const c of ['#7c8baa', '#8d8e97', '#9490a0']) assert.equal(neigeDeJour(neige(c)), false, c);
  assert.equal(neigeDeJour({ elements: [] }), false);
});

test('le ciel couvert prend la teinte de la neige, plus clair à l’horizon qu’au zénith', () => {
  const { params } = cielCouvert('#beccdc');
  assert.equal(params.custom, true);
  assert.ok(params.horizonColor > params.zenithColor);
});
