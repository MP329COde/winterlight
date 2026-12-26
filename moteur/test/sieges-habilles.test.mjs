// Un fauteuil vu comme une chaise reste habillé, garde la teinte de son étoffe et n'a qu'une assise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { genreDe, objetsVus, avisHabituels, reteinter } from '../sortie/matieres.mjs';
import { etoffeDe } from '../sortie/lumiere.mjs';
import { SIEGES } from '../modele/fabriques/sieges.mjs';
import { boiteDe } from '../modele/formes.mjs';
import { assiseVue } from '../modele/orienter.mjs';
import { compresser } from '../inventaire/masques.mjs';

test('un siège bâti rembourré est habillé, une chaise reste en bois', () => {
  const masque = compresser(new Uint8Array(400).fill(1), 20, 20), inventaire = { elements: [{ id: 'a', type: 'chaise', aire: 4 }, { id: 'b', type: 'chaise', aire: 3 }], masques: { a: masque, b: masque } };
  const objets = [{ id: 'a', type: 'chaise', modele: 'fauteuil rembourré', volume: {} }, { id: 'b', type: 'chaise', volume: {} }];
  const avis = avisHabituels(objetsVus(objets, inventaire));
  assert.equal(avis.get('a').matiere, 'tissu'); assert.equal(avis.get('b').matiere, 'bois');
  assert.equal(genreDe({ type: 'fauteuil de jardin', modele: 'fauteuil de jardin' }), 'fauteuil de jardin');
});

test('les reflets gris éclaircissent l’étoffe sans la griser', () => {
  const c = etoffeDe([60, 30, 15], [110, 100, 100]);
  assert.ok(c[0] > 60); assert.ok(Math.abs(c[0] / c[2] - 4) < 1e-9);
  const m = reteinter({ couleur: { w: 2, h: 1, data: new Uint8Array([80, 70, 70, 100, 90, 90]) } }, c), d = m.couleur.data;
  assert.ok(d[0] > 1.5 * d[2]); assert.ok(d[3] > d[0], 'le motif reste');
});

test('un fauteuil habillé a une assise, des pieds et tient dans ses cotes', () => {
  const pieces = SIEGES['fauteuil rembourré']({ l: .9, h: 1, p: .9, couleur: [90, 50, 30] }), trois = SIEGES['canapé']({ l: 2.2, h: .9, p: .9, couleur: [90, 50, 30] });
  const b = boiteDe(pieces.flatMap(p => p.triangles));
  assert.ok(b.max[0] <= .4501 && b.min[0] >= -.4501 && b.min[1] > -1e-6 && b.max[1] <= 1.0001 && Math.abs(b.max[2]) <= .4501);
  assert.ok(pieces[1].triangles.length * 2 < trois[1].triangles.length);
});

test('un coussin sur l’assise montre que le fauteuil ne tourne pas le dos', () => {
  const siege = { boite: [100, 500, 300, 900] };
  assert.equal(assiseVue(siege, [{ type: 'coussin', boite: [150, 600, 250, 700] }]), true);
  assert.equal(assiseVue(siege, [{ type: 'coussin', boite: [150, 480, 250, 540] }]), false, 'au-dessus du dossier');
  assert.equal(assiseVue(siege, [{ type: 'plaid', boite: [150, 600, 250, 700] }]), false);
});
