import test from 'node:test';
import assert from 'node:assert/strict';
import { aCoteDuSiege, dansPlateau, surComptoir, surMeuble, vuDenHaut } from '../modele/comptoir.mjs';
const meuble = { boite: [900, 600, 950, 670] }, v = { x: -1, y: 0, z: -19, l: 1.1, h: .9, p: .5, lacet: 10 };
test('un plan de travail au ras de son meuble est posé dessus', () => {
  const r = surMeuble({ boite: [894, 592, 947, 606] }, meuble, v, 1); assert.equal(r.y, .9); assert.equal(r.x, -1); assert.equal(r.z, -19); assert.ok(r.l > v.l && r.l < v.l + .1); assert.equal(r.loin, false);
});
test('ailleurs sur l’image, il garde sa place', () => {
  assert.equal(surMeuble({ boite: [700, 592, 780, 606] }, meuble, v, 1), null); assert.equal(surMeuble({ boite: [894, 480, 947, 500] }, meuble, v, 1), null); assert.equal(surMeuble({ boite: [894, 592, 947, 606] }, null, null, 1), null);
});
test('une bouteille détachée rejoint le comptoir sous elle, à l’échelle de sa nouvelle distance', () => {
  const plans = [{ boite: [894, 592, 947, 606], v: { ...v, y: .9, h: .04 } }], b = { x: -1.5, y: .7, z: -25, l: .14, h: .4, p: .14, loin: true }, r = surComptoir({ boite: [901, 570, 907, 596] }, b, plans, () => [-1.1, .94, -19], 1);
  assert.equal(r.y, .9 + .04); assert.ok(Math.abs(r.h - .4 * 19.03 / 25.04) < .01); const [g, d] = [896, 940].map(u => surComptoir({ boite: [u - 3, 570, u + 3, 596] }, b, plans, () => [-1.6, .94, -26], 1)); assert.ok(d.x - g.x > .5, 'deux bouteilles ne se superposent pas'); assert.equal(r.loin, false);
  assert.equal(surComptoir({ boite: [300, 570, 310, 596] }, b, plans, () => null, 1), null); assert.equal(surComptoir({ boite: [901, 570, 907, 596] }, { ...b, h: 1.2 }, plans, () => null, 1), null);
});

test('un panier lu devant la table revient sur le plateau, plus petit ou plus grand selon la distance', () => {
  const table = { x: 0, z: -4, l: 1.6, p: .7, lacet: 0 }, r = dansPlateau({ x: .2, z: -3.3, l: .4, h: .2, p: .4 }, table); assert.ok(Math.abs(r.z + 3.85) < 1e-9 && Math.abs(r.x - .2) < 1e-9); assert.ok(r.l > .4);
  const dedans = { x: .1, z: -4, l: .2, h: .1, p: .2 }; assert.equal(dansPlateau(dedans, table), dedans);
  const t90 = dansPlateau({ x: .6, z: -4, l: .2, h: .1, p: .2 }, { ...table, lacet: 90 }); assert.ok(Math.abs(t90.x - .25) < 1e-9, 'table tournée d’un quart de tour');
});

test('vu d’en haut, un panier sur une table est un plateau bas, à sa place sur l’image', () => {
  const v = { x: 0, z: -3, y: .3, l: .3, h: .2, p: .3 }, r = vuDenHaut({ type: 'panier', boite: [440, 780, 480, 810] }, v, .3, () => [.1, .3, -3.3], 1); assert.ok(r.h < .1 && r.x === .1 && r.z === -3.3 && r.l > .3);
  assert.equal(vuDenHaut({ type: 'panier', boite: [440, 780, 480, 810] }, v, .8, () => [.1, .3, -3.3], 1), v, 'presque à hauteur d’œil'); assert.equal(vuDenHaut({ type: 'tasse', boite: [1, 2, 3, 4] }, v, .3, () => [0, .3, -9], 1), v, 'trop loin');
});

test('un panier à côté du canapé est au sol, pas sur l’assise', () => {
  const siege = { x: 0, z: -4, l: 2, p: 1, lacet: 90 }, e = { boite: [1, 2, 3, 4] }; assert.deepEqual(aCoteDuSiege(e, siege, 0, () => [1.2, 0, -4], 4.2, 1), [1.2, 0, -4]); assert.equal(aCoteDuSiege(e, siege, 0, () => [.1, 0, -4.6], 4.6, 1), null, 'sur le siège'); assert.equal(aCoteDuSiege(e, siege, 0, () => [1.2, 0, -9], 4.2, 1), null, 'trop loin');
});
