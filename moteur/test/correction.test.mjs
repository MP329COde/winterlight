import test from 'node:test';
import assert from 'node:assert/strict';
import { dansLaScene, elementsDeZone, lireZone, masquePolygone } from '../correction/zone.mjs';
import { aire, compresser } from '../inventaire/masques.mjs';

const rect = (x0, y0, x1, y1) => { const bits = new Uint8Array(10000); for (let y = y0; y < y1; y++) bits.fill(1, y * 100 + x0, y * 100 + x1); return compresser(bits, 100, 100); };

test('le contour tracé devient un masque, un contour faux est refusé', () => {
  assert.equal(aire(masquePolygone([[.1, .1], [.3, .1], [.3, .3], [.1, .3]], 100, 100)), 400);
  for (const points of [[[0, 0], [1, 1]], [[0, 0], [2, 0], [1, 1]], 'x']) assert.throws(() => lireZone({ points }));
});

test('la sélection s’accroche aux objets visés, et au fond seulement s’il n’y a qu’eux', () => {
  const elements = [{ id: 'mur-1', type: 'mur' }, { id: 'ciel-1', type: 'ciel' }, { id: 'luge-1', type: 'luge' }, { id: 'banc-1', type: 'banc' }];
  const masques = { 'mur-1': rect(0, 0, 100, 100), 'ciel-1': rect(0, 0, 100, 20), 'luge-1': rect(20, 40, 40, 60), 'banc-1': rect(70, 70, 90, 90) };
  const zone = masquePolygone([[.18, .38], [.45, .38], [.45, .62], [.18, .62]], 100, 100);
  assert.deepEqual(elementsDeZone(elements, masques, zone).map(e => e.id), ['luge-1']);
  assert.deepEqual(elementsDeZone(elements, masques, masquePolygone([[0, 0], [1, 0], [1, .12], [0, .12]], 100, 100)).map(e => e.id), ['ciel-1']);
});

test('les parties d’un objet le suivent, pas le numéro voisin', () => {
  const scene = [{ id: 'mur-1' }, { id: 'mur-1-lames' }, { id: 'mur-10' }, { id: 'guirlande-1-fil-2' }];
  assert.deepEqual(dansLaScene(scene, ['mur-1', 'guirlande-1']).map(o => o.id), ['mur-1', 'mur-1-lames', 'guirlande-1-fil-2']);
});
