import test from 'node:test';
import assert from 'node:assert/strict';
import { appliquer } from '../ia/assister.mjs';
import { avisDe } from '../sortie/matieres.mjs';

const q = (id, sujet, valeur, voix = 2, essais = 2) => ({ id, sujet, valeur, voix, essais });

test('une identité unanime est crue, même hors famille (une luge prise pour un fauteuil), sauf si la couleur mesurée la contredit', () => {
  const inv = { elements: [{ id: 'fauteuil-de-jardin-1', type: 'fauteuil de jardin', famille: 'mobilier' }, { id: 'conifere-1', type: 'conifère', famille: 'végétation', couleur: '#2a4a32' }] };
  appliquer(inv, [q('fauteuil-de-jardin-1', 'identité', 'luge'), q('conifere-1', 'identité', 'arbre nu')]);
  const [f, c] = inv.elements;
  assert.equal(f.type, 'luge'); assert.equal(f.corrige, 'fauteuil de jardin');
  assert.equal(c.type, 'conifère'); assert.equal(c.avis, 'arbre nu');
});

test('un profil « rondins » ne s’étend pas à un mur que l’IA n’a pas vu couché', () => {
  const objets = [{ id: 'mur-2', type: 'mur' }, { id: 'mur-3', type: 'mur' }];
  const m = avisDe(objets, [q('mur-2', 'matière', 'bois'), q('mur-2', 'sens', 'horizontal'), q('mur-2', 'profil', 'rondins'), q('mur-3', 'matière', 'bois'), q('mur-3', 'sens', 'vertical', 2, 3)]);
  assert.equal(m.get('mur-2').profil, 'rondins');
  assert.equal(m.get('mur-3').profil, undefined);
});
