import assert from 'node:assert/strict';
import test from 'node:test';
import { aDemander, appliquer, departager, rivaux } from '../ia/assister.mjs';

const chaise = { id: 'chaise-1', type: 'chaise', famille: 'mobilier', confiance: .97, aire: 4, autres: [{ type: 'fauteuil', confiance: .94 }] };
const repond = choix => async question => { const l = question.split('\n').slice(2); return String(l.findIndex(t => t.includes(choix)) + 1); };

test('un nom rival fait poser la question, même sur un objet sûr', () => {
  assert.deepEqual(rivaux(chaise), ['fauteuil']);
  assert.equal(aDemander({ elements: [chaise] }).duels.length, 1);
});
test('le bâti et la végétation ne sont pas départagés', () => {
  assert.deepEqual(rivaux({ type: 'conifère', famille: 'végétation', autres: [{ type: 'feuillu', confiance: .9 }] }), []);
});
test('duel et liste complète d’accord : l’objet est renommé', async () => {
  const r = await departager(repond('armchair'), chaise, 'dedans', ['x']);
  const i = appliquer({ elements: [{ ...chaise }] }, [{ id: chaise.id, sujet: 'identité', valeur: r.id, voix: r.voix, essais: r.essais }]);
  assert.equal(i.elements[0].type, 'fauteuil');
});
test('le duel confirme le premier nom : deux questions suffisent', async () => {
  let n = 0; const r = await departager(async q => { n++; return repond('simple chair')(q); }, chaise, 'dedans', ['x']);
  assert.equal(r.id, 'chaise'); assert.equal(n, 2);
});

test('un renommage passe les garde-fous : ni vitre, ni guirlande, ni nom jamais envisagé par le détoureur', async () => {
  const { recevable } = await import('../ia/assister.mjs');
  assert.equal(recevable({ type: 'chaise', famille: 'mobilier', autres: [{ type: 'fauteuil' }] }, 'fauteuil'), true);
  assert.equal(recevable({ type: 'chaise', famille: 'mobilier', autres: [{ type: 'fauteuil' }] }, 'luge'), false);
  assert.equal(recevable({ type: 'conifère', famille: 'végétation', vu_par_vitre: 'f', autres: [{ type: 'sapin décoré' }] }, 'sapin décoré'), false);
  assert.equal(recevable({ type: 'guirlande', famille: 'décor', autres: [{ type: 'couronne' }] }, 'couronne'), false);
  assert.equal(recevable({ type: 'chemin', famille: 'zone', autres: [] }, 'eau'), true);
});
