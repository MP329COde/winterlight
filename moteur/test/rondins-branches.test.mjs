import test from 'node:test'; import assert from 'node:assert/strict'; import { coucherRondins } from '../sortie/matieres.mjs';
const mur = pas => ({ o: { carte: { pas: .14 } }, pas });
test('un mur reconnu en rondins donne son pas aux autres murs couchés', () => {
  const l = [mur(.2), mur(null)]; coucherRondins(l); assert.deepEqual(l.map(m => [m.o.avis.profil, m.o.carte.pas]), [['rondins', .2], ['rondins', .2]]);
});
test('sans aucun mur reconnu, rien ne change', () => { const l = [mur(null), mur(null)]; coucherRondins(l); assert.ok(l.every(m => !m.o.avis && m.o.carte.pas === .14)); });
