import test from 'node:test'; import assert from 'node:assert/strict';
import { cloturesSansGarde } from '../modele/lineaires.mjs';

// Une clôture sans garde-corps construit à sa place est à construire ; une clôture déjà couverte par un garde-corps construit ne l'est pas.
test('une clôture sans garde-corps construit est construite, une clôture couverte ne l’est pas deux fois', () => {
  const boite = [0, 496, 186, 557], autre = [355, 506, 480, 563];
  const cloture1 = { id: 'cloture-1', type: 'clôture', boite }, cloture2 = { id: 'cloture-2', type: 'clôture', boite: autre };
  assert.deepEqual(cloturesSansGarde([cloture1, cloture2], []).map(c => c.id), ['cloture-1', 'cloture-2']);
  assert.deepEqual(cloturesSansGarde([cloture1, cloture2], [{ id: 'garde-corps-2', boite: [354, 505, 481, 564] }]).map(c => c.id), ['cloture-1']);
  assert.deepEqual(cloturesSansGarde([cloture1, { ...cloture1 }], []).map(c => c.id), ['cloture-1']);
  assert.deepEqual(cloturesSansGarde([cloture1], [{ id: 'garde-corps-1', boite: [600, 100, 700, 200] }]).map(c => c.id), ['cloture-1']);
});

// Une main courante qui sort du cadre rentre à la limite du cadre, même quand le milieu de l'intervalle est déjà hors cadre.
test('un bout hors cadre rentre à la limite du cadre, pas au milieu de l’intervalle', async () => {
  const { rentrerDans } = await import('../modele/lineaires.mjs');
  const uA = t => 60 * (t + 15), gx1 = 373;
  assert.ok(Math.abs(rentrerDans(-6.46, -9.0, uA, u => u <= gx1) - (gx1 / 60 - 15)) < 1e-6);
});
