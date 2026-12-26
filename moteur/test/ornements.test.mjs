// Palette du sapin et papier du cadeau tirés des pixels de la photo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paletteDuSapin, papierDuCadeau } from '../sortie/ornements.mjs';

// Photo synthétique : pixels donnés en liste, masque qui couvre tous les pixels.
const photoAvec = (couleurs) => ({ width: couleurs.length, height: 1, data: Uint8ClampedArray.from(couleurs.flat()) });
const masqueTous = n => ({ w: n, h: 1, plages: [0, n] });
const repete = (c, n) => Array.from({ length: n }, () => c);

test('une photo dorée par la lumière chaude garde le rouge et or : pas de boules vertes impossibles à confirmer', () => {
  const photo = photoAvec([...repete([40, 100, 50], 300), ...repete([201, 150, 60], 60), ...repete([170, 106, 62], 60)]);
  assert.equal(paletteDuSapin(photo, masqueTous(photo.width)), 'classic');
});

test('des boules bleues ou blanches se voient malgré la lumière : bleu royal, nordique', () => {
  for (const [c, nom] of [[[40, 60, 140], 'royal'], [[225, 222, 215], 'nordic']]) {
    const photo = photoAvec([...repete([40, 100, 50], 300), ...repete(c, 90), ...repete([160, 120, 60], 60)]);
    assert.equal(paletteDuSapin(photo, masqueTous(photo.width)), nom);
  }
});

test('le sapin prend la palette rouge et or quand ses boules sont rouges et dorées', () => {
  const feuillage = repete([40, 100, 50], 300);
  const rouge = repete([160, 20, 25], 60), or = repete([200, 150, 60], 60);
  const photo = photoAvec([...feuillage, ...rouge, ...or]);
  assert.equal(paletteDuSapin(photo, masqueTous(photo.width)), 'classic');
});

test('pas assez de décor : pas de palette choisie', () => {
  const photo = photoAvec(repete([40, 100, 50], 100));
  assert.equal(paletteDuSapin(photo, masqueTous(photo.width)), null);
});

test('le cadeau prend le papier kraft, crème et rouge sombre', () => {
  const kraft = repete([150, 115, 75], 200), rubanRouge = repete([133, 18, 15], 40);
  const photo = photoAvec([...kraft, ...rubanRouge]);
  assert.equal(papierDuCadeau(photo, masqueTous(photo.width)), 2);
});

test('le cadeau vert et rouge prend le papier vert à rayures', () => {
  const vert = repete([12, 45, 30], 200);
  const photo = photoAvec(vert);
  assert.equal(papierDuCadeau(photo, masqueTous(photo.width)), 1);
});
