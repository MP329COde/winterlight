import assert from 'node:assert/strict';
import test from 'node:test';
import { compresser } from '../inventaire/masques.mjs';
import { continu, fils, supporter } from '../modele/fil.mjs';

const masque = (w, h, f) => compresser(Uint8Array.from({ length: w * h }, (_, i) => f(i % w, Math.floor(i / w)) ? 1 : 0), w, h);
test('une arche garde ses deux branches', () => {
  const [f, ...reste] = fils(masque(100, 100, (x, y) => x >= 20 && x <= 80 && y >= 20 && y <= 90 && (x < 26 || x > 74 || y < 26))); assert.equal(reste.length, 0);
  const bas = f.points.filter(p => p[1] > 60), g = bas.filter(p => p[0] < 30), d = bas.filter(p => p[0] > 70); assert.ok(g.length > 1 && d.length > 1 && g.length + d.length === bas.length); assert.ok(f.epaisseur > 4 && f.epaisseur < 9);
});
test('une guirlande coupée donne deux fils, les miettes sont oubliées', () => { const l = fils(masque(200, 40, (x, y) => y > 15 && y < 21 && (x < 120 || x > 130 && x < 180) || x === 195 && y === 2)); assert.equal(l.length, 2); assert.ok(l[0].points.length > l[1].points.length); });
test('support : un seul objet quand il porte presque tout, sinon le plus proche', () => {
  const garde = { boite: [0, 50, 100, 90], rang: 0 }, autre = { boite: [100, 50, 200, 90], rang: 0 }, porte = { boite: [20, 0, 60, 80], rang: 2 };
  assert.ok(supporter([[25, 5], [30, 10], [50, 20], [55, 30], [58, 60]], [garde, porte], 4).every(s => s === porte));
  assert.deepEqual(supporter([[10, 60], [50, 60], [150, 60], [190, 60], [400, 0]], [garde, autre], 4), [garde, garde, autre, autre, null]);
});

test('au bord d’un plancher, la guirlande suit le coin', async () => { const { accroches } = await import('../sortie/scene.mjs'), { points, sag } = accroches([[0, 1, 0], [3, 1, 0], [3, 1, -3]], 1.5, true); assert.equal(points.length, 5); assert.ok(points.every(p => Math.abs(p[2]) < 1e-6 || Math.abs(p[0] - 3) < 1e-6)); assert.ok(sag > .1); });

test('un morceau déjà reconnu comme une autre guirlande n’est pas refait', () => {
  const m = masque(200, 60, (x, y) => (y > 5 && y < 10 && x > 10 && x < 190) || (y > 40 && y < 45 && x > 50 && x < 120)), autre = masque(200, 60, (x, y) => y > 40 && y < 46 && x > 50 && x < 120);
  assert.equal(fils(m).length, 2); assert.equal(fils(m, { autres: [autre] }).length, 1); assert.equal(fils(autre, { autres: [m] }).length, 1);
});
test('un fil tenu par un poteau ne s’accroche pas à la fenêtre qu’il croise', () => {
  const poteau = { boite: [0, 0, 10, 100], rang: 1 }, baie = { boite: [40, 0, 80, 100], rang: 2 }, pts = [[5, 10], [30, 10], [60, 10], [120, 10]];
  assert.deepEqual(supporter(pts, [poteau, baie], 3), [poteau, null, null, null]); assert.equal(supporter(pts, [baie], 3)[2], baie);
});
test('un fil ne saute pas en profondeur, mais tourne à un angle', () => {
  const a = { z: -5 }, b = { z: -9 }, c = { z: -5.2 }, pts = [0, 1, 2, 3, 4], placer = (p, s) => [p * .1, 0, s.z];
  assert.deepEqual(continu(pts, [a, a, a, b, b], placer, 1), [a, a, a, a, a]); assert.deepEqual(continu(pts, [a, a, a, c, c], placer, 1), [a, a, a, c, c]);
});
