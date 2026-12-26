import test from 'node:test'; import assert from 'node:assert/strict';
import { lames } from '../modele/lames.mjs';
// Un mur de rondins : le bout de chaque rondin au bord du mur est fermé par une face plate, sans dent sur le bord.
test('les rondins se terminent droit au bord du mur, sans dent', () => {
  const mur = [[0, 5, -3], [0, 5, 3], [0, 0, 3], [0, 0, -3]];
  const paquets = lames(mur, { vers: [5, 1.5, 0], sens: 'niveau', profil: 'rond', jeu: 0, pas: .24, bombe: .12 });
  const bord = paquets.flat().flat().filter(p => Math.abs(p[2] + 3) < 1e-6);
  const profondeurs = bord.map(p => p[0]);
  assert.ok(Math.min(...profondeurs) < 1e-6, 'la face plate touche le mur');
  assert.ok(Math.max(...profondeurs) > .1,'et monte jusqu’au ventre du rondin, sans rentrer');
});
