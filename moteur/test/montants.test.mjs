import test from 'node:test';
import assert from 'node:assert/strict';
import { prolongerPoteaux } from '../inventaire/montants.mjs';
import { cadre, compresser } from '../inventaire/masques.mjs';
import { marcheVue } from '../modele/parement.mjs';

const W = 100, H = 200, image = f => { const data = new Uint8Array(W * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set(f(x, y), 3 * (y * W + x)); return { width: W, height: H, data }; };
const poteau = () => { const b = new Uint8Array(W * H); for (let y = 100; y < 180; y++) b.fill(1, y * W + 40, y * W + 50); return { type: 'poteau', masque: compresser(b, W, H) }; }, noir = [30, 30, 34], bois = [150, 90, 50], ciel = [120, 140, 180];
test('un poteau coupé par la détection continue jusqu’à la poutre', () => {
  const e = poteau(); prolongerPoteaux([e], image((x, y) => y < 40 ? noir : x >= 40 && x < 50 ? noir : x < 40 ? ciel : bois)); assert.ok(Math.abs(cadre(e.masque)[1] - 40) < 4, `${cadre(e.masque)}`);
});
test('un poteau qui finit vraiment là garde son masque', () => { const e = poteau(), m = e.masque; prolongerPoteaux([e], image((x, y) => y >= 100 && x >= 40 && x < 50 ? noir : bois)); assert.equal(e.masque, m); });
test('une marche au bord de l’eau est posée sur le bas de son contour', () => {
  const c = marcheVue([[-1, 0], [1, 0], [1, 4], [-1, 4]], (u, v) => [u, -v], .5); assert.ok(Math.abs(Math.min(...c.map(p => p[1])) - 4) < 1e-6 && Math.abs(Math.max(...c.map(p => p[1])) - 4.5) < 1e-6); assert.ok(Math.max(...c.map(p => p[0])) < 1.01);
});
test('les pierres d’un muret passent derrière les marches qui en descendent', async () => {
  const { derriereMarches } = await import('../modele/parement.mjs'), sol = (u, v) => [u, 0, -v], l = { ids: [], pixels: [[0, 50], [50, 50], [100, 50]], points: [[0, -50], [50, -50], [100, -50]] };
  const r = derriereMarches(l, [[[40, 40], [60, 40], [60, 60], [40, 60]]], sol); assert.equal(r.points.length, r.pixels.length); assert.ok(r.pixels.filter(p => p[0] >= 40 && p[0] <= 60).every(p => p[1] === 40)); assert.equal(r.pixels.length, 7);
  assert.deepEqual(derriereMarches(l, [[[40, 200], [60, 200], [60, 260], [40, 260]]], sol).pixels, l.pixels);
});
test('la rangée de pierres s’interrompt à l’endroit des marches', async () => {
  const { morceauxDeMuret } = await import('../modele/parement.mjs'), l = { pixels: [[0, 5], [50, 5], [100, 5]], points: [[0, 1], [5, 1], [10, 1]] };
  assert.deepEqual(morceauxDeMuret(l, [[40, 60]]), [[[0, 1], [4, 1]], [[6, 1], [10, 1]]]); assert.deepEqual(morceauxDeMuret(l, []), [l.points]); assert.deepEqual(morceauxDeMuret(l, [[-5, 20]]), [l.points]);
});
