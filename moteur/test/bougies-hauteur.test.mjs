// Une bougie garde la hauteur mesurée sur la photo : pas de réduction à 80 % à la sortie de la scène.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { versScene } from '../sortie/scene.mjs';

test('la hauteur de la bougie dans la scène est celle du volume construit', () => {
  const volume = { x: 0, y: .75, z: -4, l: .14, h: .3, p: .14 };
  const resultat = { metre: 1, objets: [{ id: 'bougie-1', type: 'bougie', volume, pieces: [], couleur: '#da9d6d', simple: true }], elements: [] };
  const sortie = versScene(resultat, { id: 'test-bougie', titre: 'Test bougie', camera: { champ: 40, inclinaison: 0, roulis: 0, cap: 0, confiance: 1 }, lieu: 'dedans', inventaire: null, photo: null });
  const el = sortie.scene.elements.find(e => e.id === 'bougie-1');
  assert.ok(el, 'la bougie est dans la scène');
  assert.equal(el.type, 'candle');
  assert.ok(Math.abs(el.params.height - .3) < .005, `hauteur ${el.params.height} au lieu de 0.3`);
});
