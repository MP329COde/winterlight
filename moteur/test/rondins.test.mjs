import test from 'node:test'; import assert from 'node:assert/strict'; import { lames } from '../modele/lames.mjs'; import { avisDe } from '../sortie/matieres.mjs';
test('des rondins sont bombés vers le regard ; des planches restent plates', () => {
  const mur = [[0, 0, -4], [3, 0, -4], [3, 2, -4], [0, 2, -4]], o = { vers: [0, 1, 0], sens: 'niveau', pas: .25, jeu: 0 }, z = l => l.flat(2).map(p => p[2]);
  const plat = lames(mur, o), rond = lames(mur, { ...o, profil: 'rond' }); assert.ok(Math.max(...z(plat)) < -3.98); assert.ok(Math.max(...z(rond)) > -3.93); assert.ok(z(rond).every(Number.isFinite)); assert.ok(rond.flat().length > plat.flat().length);
});
test('une réponse unanime « rondins » vaut pour les murs couchés, pas pour les autres', () => {
  const q = (id, sujet, valeur, voix = 2) => ({ id, sujet, valeur, voix, essais: 2 }), objets = [{ id: 'a', type: 'mur' }, { id: 'b', type: 'mur' }];
  const m = avisDe(objets, [q('a', 'matière', 'bois'), q('a', 'sens', 'horizontal'), q('a', 'profil', 'rondins'), q('b', 'matière', 'bois'), q('b', 'sens', 'vertical')]); assert.equal(m.get('a').profil, 'rondins'); assert.equal(m.get('b').profil, undefined);
  assert.equal(avisDe(objets, [q('a', 'matière', 'bois'), q('a', 'sens', 'horizontal'), q('a', 'profil', 'rondins', 1)]).get('a').profil, undefined);
});

test('en façade, les rondins restent derrière une vitre posée à 6 cm du mur', () => {
  const mur = [[0, 0, -4], [3, 0, -4], [3, 2, -4], [0, 2, -4]], z = lames(mur, { vers: [0, 1, 0], sens: 'niveau', pas: .25, jeu: 0, profil: 'rond', bombe: .03 }).flat(2).map(p => p[2]); assert.ok(Math.max(...z) < -4 + .045); assert.ok(Math.max(...z) > -4 + .035);
});
