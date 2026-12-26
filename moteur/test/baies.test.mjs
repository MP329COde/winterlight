import test from 'node:test'; import assert from 'node:assert/strict'; import { basCache, derriereVitre, boutDeRive, portique } from '../modele/exterieur.mjs'; import { devantBaie } from '../modele/lineaires.mjs';
const grande = { id: 'a', type: 'fenêtre', boite: [440, 500, 520, 640] }, f = { a: 0, b: 1, bas: .7, haut: 1.8 }, garde = { type: 'garde-corps', boite: [300, 620, 530, 730] };
test('une fenêtre au milieu d’une autre est vue à travers, une imposte ne l’est pas', () => {
  assert.ok(derriereVitre({ id: 'b', type: 'fenêtre', boite: [470, 522, 502, 614] }, [grande]));
  assert.ok(!derriereVitre({ id: 'c', type: 'fenêtre', boite: [440, 500, 520, 540] }, [grande])); assert.ok(!derriereVitre(grande, [grande]));
});
test('derrière un garde-corps, la baie descend au plancher', () => {
  assert.ok(Math.abs(basCache(grande, f, [garde], [.3, 0]) - .33) < 1e-9); assert.equal(basCache(grande, f, [], [.3]), null);
  assert.equal(basCache({ ...grande, boite: [440, 400, 520, 560] }, f, [garde], [.3]), null, 'bas visible au-dessus du garde-corps');
  assert.equal(basCache(grande, { ...f, haut: .9 }, [garde], [.3]), null, 'une petite lucarne ne s’étire pas'); assert.equal(basCache(grande, f, [garde], [-1]), null, 'plancher trop loin');
});
test('un garde-corps vu devant une baie passe au bord du plancher', () => {
  const e = { id: 'g', type: 'garde-corps', boite: [430, 580, 620, 660] }, baie = { id: 'a', type: 'fenêtre', baie: { axe: 2, valeur: -7, contour: [] } }, ctx = { faits: new Map([['a', baie]]), inventaire: { elements: [{ ...grande, boite: [440, 480, 530, 600] }, e] }, planchers: () => [{ y: .4, contour: [[-3, 6], [3, 6], [3, 9], [-3, 9]] }], metre: 1 };
  const p = devantBaie({ axe: 2, valeur: -7.3 }, e, ctx); assert.ok(Math.abs(p.valeur + 6.05) < .01, String(p.valeur)); assert.equal(p.sol, .4);
  assert.equal(devantBaie({ axe: 2, valeur: -6 }, e, ctx).valeur, -6, 'déjà devant'); assert.equal(devantBaie({ axe: 2, valeur: -7.3 }, { ...e, boite: [700, 580, 900, 660] }, ctx).valeur, -7.3, 'à côté de la baie');
  assert.equal(devantBaie({ axe: 2, valeur: -7.3 }, e, { ...ctx, planchers: () => [] }).valeur, -6.5, 'sans plancher');
});
test('deux poteaux d’angle donnent la profondeur, la largeur et le faîte d’un pignon', () => {
  // Pignon réel à 6 de profondeur, de -2 à 2, faîte à 4 ; le toit mesuré est à 5, trop près.
  const rayon = (u, v) => [(u - 500) / 500, (500 - v) / 500, -1], px = (x, y, z) => [500 + 500 * x / -z, 500 - 500 * (y - 1) / -z], pot = (id, x) => ({ id, boite: [px(x - .1, 0, -6)[0], px(0, 1.6, -6)[1], px(x + .1, 0, -6)[0], px(0, 0, -6)[1]] }), poteaux = [pot('g', -1.9), pot('d', 1.9)];
  const base = { poteaux, pointe: px(0, 4, -6), bas: px(1.9, 1.7, -6), l: 2, k: 0, profondeur: -5, rayon, pied: e => { const r = rayon((e.boite[0] + e.boite[2]) / 2, e.boite[3]), t = -1 / r[1]; return r.map(v => v * t); } }, r = portique(base);
  assert.ok(r); assert.ok(Math.abs(r.za + 6) < .01 && Math.abs(r.F) < .01 && Math.abs(r.T - 4) < .01); assert.ok(Math.abs(r.cotes[0] + 2) < .01 && Math.abs(r.cotes[1] - 2) < .01); assert.deepEqual(r.ids, ['g', 'd']);
  assert.equal(portique({ ...base, poteaux: [poteaux[0]] }), null, 'un seul poteau'); assert.equal(portique({ ...base, pointe: px(1.4, 4, -6) }), null, 'faîte décentré'); assert.equal(portique({ ...base, profondeur: -12 }), null, 'trop loin');
  const loin = (id, x) => ({ id, boite: [px(x - .1, 0, -6)[0], px(0, 1.6, -6)[1], px(x + .1, 0, -6)[0], px(0, 0, -6)[1]] }); assert.equal(portique({ ...base, poteaux: [loin('a', 8.1), loin('b', 11.9)], pointe: px(10, 4, -6), bas: px(11.9, 1.7, -6) }), null, 'vu par la tranche');
});
test('la rive d’un pignon se suit jusqu’à son coude', () => {
  const maison = [[400, 100], [300, 300], [300, 600], [900, 600], [900, 300], [600, 250]]; assert.deepEqual(boutDeRive(maison, [402, 102], -1, 1000), [300, 300]);
  const pan = [[400, 100], [455, 205], [510, 310], [600, 330], [605, 280]]; assert.deepEqual(boutDeRive(pan, [400, 100], 1, 1000), [510, 310], 'la rive raide, pas le faîtage'); assert.equal(boutDeRive(pan, [100, 100], 1, 1000), null);
});
