import test from 'node:test';
import assert from 'node:assert/strict';
import { FABRIQUES } from '../modele/fabriques/index.mjs';
import { vantauxDoubles } from '../inventaire/fusion.mjs';
import { compresser } from '../inventaire/masques.mjs';

test('une porte vitrée libre est un cadre ajouré', () => {
  const [{ triangles }] = FABRIQUES['porte vitrée']({ l: 1.8, h: 2.2, p: .08, couleur: [40, 40, 40] });
  // Aucun sommet au cœur d'un vantail : la place de la vitre reste vide.
  assert.ok(triangles.flat().every(([x, y]) => !(x > .15 && x < .75 && y > .3 && y < 1.9)));
});

test('deux détections du même vantail n’en font qu’une, deux portes voisines restent deux', () => {
  const porte = (x0, x1, score) => { const bits = new Uint8Array(10000); for (let y = 10; y < 90; y++) bits.fill(1, y * 100 + x0, y * 100 + x1); return { type: 'porte vitrée', score, masque: compresser(bits, 100, 100) }; };
  const a = porte(10, 40, .9), b = porte(10, 41, .7), c = porte(45, 75, .8);
  assert.deepEqual([...vantauxDoubles([a, b, c])], [b]);
});
