import test from 'node:test'; import assert from 'node:assert/strict';
import { avisDe } from '../sortie/matieres.mjs';
import { reculerMur } from '../sortie/scene.mjs';

test('un mur de rondins recule avec sa plaque et ses carreaux, sans changer son contour', () => {
  const points = [[0, 0, 0], [3, 0, 0], [3, 2, 0], [0, 2, 0]], mur = { position: [1, 0, -4], params: { points }, suite: [{ position: [2, 0, -4] }] };
  reculerMur(mur, [0, 1, 4], .12);
  assert.deepEqual(mur.position, [1, 0, -4.12]); assert.deepEqual(mur.suite[0].position, [2, 0, -4.12]); assert.equal(mur.params.points, points);
});

test('un sol lu en bois par la couleur n’est pas de la laine ; un tapis le reste', () => {
  const objets = [{ id: 'sol-1', type: 'sol' }, { id: 'tapis-1', type: 'tapis' }, { id: 'sol-2', type: 'sol' }];
  const reponses = objets.map(o => ({ id: o.id, sujet: 'matière', valeur: 'laine', voix: 2, essais: 2 }));
  const m = avisDe(objets, reponses, new Map([['sol-1', { matiere: 'bois' }], ['tapis-1', { matiere: 'laine' }]]));
  assert.equal(m.has('sol-1'), false); assert.equal(m.get('tapis-1').matiere, 'laine'); assert.equal(m.get('sol-2').matiere, 'laine'); // sans lecture de la couleur, une moquette reste possible
});

test('un luminaire tout en hauteur reste un lampadaire ; un plaid dit « tissu » garde sa maille', async () => {
  const { contredit } = await import('../ia/assister.mjs');
  assert.equal(contredit({ type: 'lampadaire', boite: [0, 431, 20, 886] }, 'lampe à poser'), true);
  assert.equal(contredit({ type: 'lampadaire', boite: [0, 400, 200, 600] }, 'lampe à poser'), false);
  const r = [{ id: 'plaid-1', sujet: 'matière', valeur: 'tissu', voix: 2, essais: 2 }];
  assert.equal(avisDe([{ id: 'plaid-1', type: 'plaid' }], r).has('plaid-1'), false);
});
