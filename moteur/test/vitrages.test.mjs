import assert from 'node:assert/strict';
import test from 'node:test';
import { vitragesDePorte } from '../inventaire/vitrages.mjs';
import { cadre, compresser } from '../inventaire/masques.mjs';

const W = 600, H = 300, rect = (x0, y0, x1, y1) => { const b = new Uint8Array(W * H); for (let y = y0; y < y1; y++) b.fill(1, y * W + x0, y * W + x1); return compresser(b, W, H); };
const photo = (fond, ...l) => { const data = new Uint8Array(W * H * 3).fill(fond); for (const [x0, y0, x1, y1, v] of l) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.fill(typeof v === 'function' ? v(x) : v, 3 * (y * W + x), 3 * (y * W + x) + 3); return { width: W, height: H, data }; };
const porte = () => ({ type: 'porte', masque: rect(250, 50, 310, 250), score: .8 });
test('deux vitres éclairées autour d’une porte pleine deviennent des fenêtres', () => {
  const r = vitragesDePorte([porte()], photo(45, [250, 50, 310, 250, 25], [222, 50, 246, 250, 150], [314, 50, 338, 250, 140])).filter(e => e.type === 'fenêtre'); assert.equal(r.length, 2); const x = r.map(e => cadre(e.masque)).sort((a, b) => a[0] - b[0]); assert.ok(Math.abs(x[0][0] - 222) < 4 && Math.abs(x[1][2] - 338) < 4, JSON.stringify(x));
});
test('ni un halo d’applique, ni un mur clair, ni un poteau ne sont des vitres', () => {
  const halo = x => Math.max(30, 140 - Math.abs(x - 335) * 4); assert.equal(vitragesDePorte([porte()], photo(30, [250, 50, 310, 250, 25], [310, 50, 380, 250, halo])).length, 1);
  assert.equal(vitragesDePorte([porte()], photo(140, [250, 50, 310, 250, 25])).length, 1);
  assert.equal(vitragesDePorte([porte(), { type: 'poteau', masque: rect(222, 0, 248, 300), score: .9 }], photo(45, [250, 50, 310, 250, 25], [222, 0, 248, 300, 150])).length, 2);
});
test('une porte à deux battants clairs est vitrée, et la porte vue dedans disparaît', () => {
  const r = vitragesDePorte([porte(), { type: 'porte', masque: rect(284, 55, 308, 245), score: .6 }], photo(30, [250, 50, 310, 250, 25], [254, 55, 278, 245, 110], [284, 55, 306, 245, 120])); assert.deepEqual(r.map(e => e.type), ['porte vitrée', 'fenêtre', 'fenêtre']); assert.ok(r[1].parent === r[0]);
});
test('une rampe vue dans la vitre est dans la maison', () => {
  const g = { type: 'garde-corps', masque: rect(318, 80, 334, 140), score: .7 }; vitragesDePorte([porte(), g], photo(45, [250, 50, 310, 250, 25], [222, 50, 246, 250, 150], [314, 50, 338, 250, 140])); assert.equal(g.travers, true);
});

test('des barreaux serrés ne sont pas du verre, une vitre entre poteaux si, un objet devant ne compte pas', async () => {
  const { partCalme, gardeCorpsVitres } = await import('../inventaire/vitrages.mjs'), barreaux = Array.from({ length: 200 }, (_, i) => i % 7 < 3 ? 40 : 130), verre = Array.from({ length: 200 }, (_, i) => i % 60 < 4 ? 40 : 130 + i / 20);
  assert.ok(partCalme(barreaux, 70) < .1); assert.ok(partCalme(verre, 70) > .6); assert.ok(partCalme(barreaux.map((v, i) => i > 90 && i < 130 ? NaN : v), 70) < .1); assert.equal(partCalme(Array(50).fill(NaN), 70), null);
  const e = x => ({ type: 'garde-corps', masque: rect(100, 100, 400, 170), x }), a = e(1), b = e(2), poser = pas => photo(130, ...Array.from({ length: Math.floor(300 / pas) }, (_, i) => [100 + i * pas, 100, 100 + i * pas + 3, 170, 40])); gardeCorpsVitres([a], poser(7)); gardeCorpsVitres([b], poser(75)); assert.equal(a.variante, undefined); assert.equal(b.variante, 'verre');
});

test('le morceau d’un garde-corps en verre détouré deux fois est réuni au grand, une rampe à barreaux derrière reste', async () => {
  const { morceauxDeVerre } = await import('../inventaire/vitrages.mjs'), g = { type: 'garde-corps', variante: 'verre', masque: rect(100, 100, 400, 170) }, m = { type: 'garde-corps', variante: 'verre', masque: rect(100, 105, 160, 170) }, r = { type: 'garde-corps', masque: rect(200, 105, 260, 170) }; assert.deepEqual(morceauxDeVerre([g, m, r]), [m]);
});
