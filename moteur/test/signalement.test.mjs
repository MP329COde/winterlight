import test from 'node:test';
import assert from 'node:assert/strict';
import { compterObjets, signaler } from '../io/signalement.mjs';

const bon = { mode: 'approfondi', detoureur: 'SAM 3', lieu: { lieu: 'dehors', confiance: .9 }, camera: { fragile: false, bas: 50, haut: 52 }, couverture: .95, objets: { total: 100, manquants: 1, faibles: 5 }, scene: true };
test('un bon calcul approfondi ne signale rien', () => assert.deepEqual(signaler(bon), { mode: 'approfondi', graves: 0, relancer_en_approfondi: false, conseil: null, problemes: [] }));
test('un calcul rapide dit toujours ce qu’il ne fait pas', () => { const s = signaler({ ...bon, mode: 'rapide' }); assert.equal(s.graves, 0); assert.match(s.conseil, /approfondi/); assert.equal(s.relancer_en_approfondi, false); });
test('un gros problème en rapide propose l’approfondi, le plus grave en premier', () => { const s = signaler({ ...bon, mode: 'rapide', camera: { fragile: true, bas: 40, haut: 70 }, absents: ['GeoCalib'] }); assert.equal(s.relancer_en_approfondi, true); assert.equal(s.problemes[0].sujet, 'caméra'); assert.equal(s.problemes.at(-1).gravite, 'mineur'); });
test('des éléments manquants sont comptés', () => { assert.equal(signaler({ ...bon, objets: { total: 100, manquants: 20, faibles: 0 } }).graves, 1); assert.equal(signaler({ ...bon, objets: { total: 100, manquants: 5, faibles: 0 } }).graves, 0); });
test('sans détoureur, une seule cause est donnée', () => { const s = signaler({ mode: 'rapide', detoureur: null, lieu: null, camera: null, couverture: null, scene: false }); assert.deepEqual(s.problemes.map(p => p.sujet), ['inventaire']); });
test('un élément construit sous un autre nom n’est pas un manque', () => {
  const e = (id, type, aire = 1) => ({ id, type, aire }), r = compterObjets([e('mur-1', 'mur'), e('foret-1', 'forêt'), e('poteau-1', 'poteau'), e('poteau-2', 'poteau'), e('rocher-1', 'rocher', .01), e('canape-1', 'canapé')], [{ id: 'facade-1' }, { id: 'poteau-1' }, { id: 'canape-1-lames' }], { elements: { 'poteau-1': { iou: .1 }, 'canape-1': { iou: .8 } } });
  assert.deepEqual(r, { total: 3, manquants: 1, faibles: 1 });
});
