import test from 'node:test';
import assert from 'node:assert/strict';
import { prolongerPorche } from '../modele/porche.mjs';
import { trianguler } from '../modele/contours.mjs';

const C = [[8, 6], [8, 10], [2, 10], [2, 6]], P = (x, d, h = 1.5) => ({ x, y: .3, z: -d, l: .1, h }), mur = { axe: 0, valeur: 2.8, long: [-13, -9] }, m = .5;
const aire = c => Math.abs(c.reduce((s, p, i) => { const q = c[(i + 1) % c.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
test('un porche va jusqu’à son dernier poteau, le long du mur, dans les deux sens de parcours', () => {
  for (const c of [C, C.slice().reverse()]) { const r = prolongerPorche(c, .5, [P(2, 9), P(2, 10.5), P(2, 12)], [mur], m); assert.ok(Math.abs(Math.max(...r.map(p => p[1])) - 12.5) < 1e-9); assert.ok(Math.abs(aire(r) - 24 - .8 * 2.5) < 1e-6); assert.equal(trianguler(r).length, r.length - 2); }
});
test('sans mur à longer, sans poteau de proche en proche ou à une autre hauteur, le plancher ne bouge pas', () => {
  const loin = [P(2, 9), P(2.4, 12.6)]; assert.ok(Math.abs(Math.max(...prolongerPorche(C, .5, loin, [mur], m).map(p => p[1])) - 10.89) < .01); // placé trop loin, il est ramené sur le bord
  assert.equal(prolongerPorche(C, .5, [P(2, 9), P(2, 10.5)], [], m), C); assert.equal(prolongerPorche(C, .5, [P(2, 9), P(2, 14)], [mur], m), C); assert.equal(prolongerPorche(C, .5, [P(2, 9), P(2, 10.5, .3)], [mur], m), C); assert.equal(prolongerPorche(C, .5, [P(2, 9)], [mur], m), C);
});
test('une guirlande cache la main courante : le sommet du garde-corps vient de sa boîte', async () => {
  const { sommetCache } = await import('../modele/lineaires.mjs'), vue = { rayon: (u, v) => [(u - 500) / 1000, (500 - v) / 1000, -1] }, plan = { axe: 2, valeur: -5 };
  const e = { type: 'garde-corps', boite: [300, 520, 700, 640], contour: [[300, 560], [700, 560], [700, 640], [300, 640]] }, g = { type: 'guirlande', boite: [290, 515, 710, 580] };
  assert.ok(Math.abs(sommetCache(e, [g], vue, plan, 1000, 1000) - .9) < 1e-9);
  assert.equal(sommetCache(e, [], vue, plan, 1000, 1000), null); assert.equal(sommetCache({ ...e, boite: [300, 558, 700, 640] }, [g], vue, plan, 1000, 1000), null);
});
test('un escalier de côté commence au bout du garde-corps voisin et va jusqu’à la tête de sa rampe', async () => {
  const { ouverture } = await import('../modele/porche.mjs'), lire = u => u / 100, e = { type: 'escalier', boite: [100, 500, 200, 620], contour: [[130, 500], [200, 540], [190, 620], [100, 600]] }, g = { type: 'garde-corps', boite: [203, 505, 400, 590] };
  assert.deepEqual(ouverture(e, [g], lire, [1.6, 2.6], .5), [1.3, 2.03]); assert.equal(ouverture(e, [], lire, [1.6, 2.6], .5), null);
  assert.equal(ouverture(e, [{ ...g, boite: [203, 505, 400, 620] }], lire, [1.6, 2.6], .5), null); // il descend avec les marches : c'est une rampe
});
test('un garde-corps continue derrière l’escalier si les poteaux du fond s’arrêtent à sa main courante', async () => {
  const { suiteDuGardeCorps } = await import('../modele/porche.mjs'), g = { a: -9, b: -7, valeur: 2 }, p = (t, bas) => ({ t, valeur: 2, bas });
  assert.deepEqual(suiteDuGardeCorps(g, [p(-8, 590), p(-10, 588), { t: -13.2, valeur: 2.4, bas: 591 }], [[-9.7, -9]], () => 590, .5), [-11, -9.7]);
  const fond = [p(-10, 588), p(-11, 591)]; assert.equal(suiteDuGardeCorps(g, fond, [[-10.8, -9.5]], () => 590, .5), null); assert.equal(suiteDuGardeCorps(g, fond, [], () => 590, .5, [[-12, -9.5]]), null); // ni en travers d'un escalier, ni en double
  assert.deepEqual(suiteDuGardeCorps(g, [{ ...p(-10, 588), l: .2 }], [], () => 590, .5), [-10.725, -9]);
  assert.equal(suiteDuGardeCorps(g, [p(-10, 650), p(-11, 650)], [[-9.7, -9]], () => 590, .5), null); assert.equal(suiteDuGardeCorps(g, [p(-8, 590)], [], () => 590, .5), null);
});
test('un garde-corps est jointif si le fond clair ne se voit pas au travers', async () => {
  const { jointif } = await import('../modele/porche.mjs'), n = (c, k = 20) => Array(k).fill(c), neige = [120, 135, 170], bois = [97, 62, 29], sombre = [40, 45, 60];
  assert.equal(jointif(n(neige), n(bois)), true); assert.equal(jointif(n(neige), [...n(bois, 14), ...n(neige, 6)]), false); assert.equal(jointif(n(sombre), n(bois)), false); assert.equal(jointif([], []), false);
});
