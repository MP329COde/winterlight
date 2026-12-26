import test from 'node:test';
import assert from 'node:assert/strict';
import { choisirUnanime } from '../ia/questions.mjs';

const CHOIX = ['chaise', 'lampe', 'rien'].map(t => ({ id: t, texte: t }));
const repondre = (suite) => { let n = 0; return async q => { const ligne = q.split('\n').filter(l => /^\d\. /.test(l)); const cible = suite[n++]; return cible === null ? 'je ne sais pas' : String(ligne.findIndex(l => l.endsWith(` ${cible}`)) + 1); }; };

test('une zone n’est retenue que si les trois réponses sont identiques', async () => {
  assert.equal((await choisirUnanime(repondre(['lampe', 'lampe', 'lampe']), 'q', CHOIX, [])).id, 'lampe');
  assert.equal((await choisirUnanime(repondre(['lampe', 'lampe', 'chaise']), 'q', CHOIX, [])).id, null);
  assert.equal((await choisirUnanime(repondre(['lampe', null, 'lampe']), 'q', CHOIX, [])).id, null);
});
import { lireNom } from '../ia/questions.mjs';
test('la réponse par nom est lue, la dernière citée compte, un nom inconnu donne null', () => {
  assert.equal(lireNom('The answer is lampe', CHOIX), 'lampe'); assert.equal(lireNom('chaise, non : lampe', CHOIX), 'lampe'); assert.equal(lireNom('a sofa', CHOIX), null);
});

test('une détection déjà expliquée par un élément connu n’est pas ajoutée', async () => {
  const { nouveaux } = await import('../inventaire/zones.mjs');
  const connus = { a: { w: 10, h: 10, plages: [0, 50] } }, double = { masque: { w: 10, h: 10, plages: [0, 40] } }, neuf = { masque: { w: 10, h: 10, plages: [60, 20] } };
  assert.deepEqual(nouveaux([double, neuf], connus), [neuf]);
});
