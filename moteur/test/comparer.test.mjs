import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comparerElement, comparerScene, distances } from '../rendu/comparer.mjs';
import { compresser } from '../inventaire/masques.mjs';
const W = 120, H = 90, r = (x0, y0, x1, y1) => { const b = new Uint8Array(W * H); for (let y = y0; y < y1; y++) b.fill(1, y * W + x0, y * W + x1); return b; }, m = b => compresser(b, W, H);
test('formes identiques, décalées, disjointes, vides', () => {
  const a = r(20, 20, 60, 60); assert.deepEqual(comparerElement(m(a), a), { iou: 1, precision: 1, rappel: 1, ecart_bord: 0, decalage: [0, 0] });
  const d = comparerElement(m(a), r(23, 20, 63, 60)); assert.ok(Math.abs(d.iou - 37 / 43) < 1e-9); assert.ok(Math.abs(d.decalage[0] - 3) < 1e-9 && d.ecart_bord > 1 && d.ecart_bord < 3);
  assert.equal(comparerElement(m(a), r(80, 20, 90, 30)).iou, 0); assert.equal(comparerElement(m(a), new Uint8Array(W * H)).ecart_bord, null);
});
test('zone ignorée', () => { const v = new Uint8Array(W * H).fill(1); for (let i = 0; i < v.length; i++) if (i % W < 40) v[i] = 0; assert.equal(comparerElement(m(r(20, 20, 60, 60)), r(35, 20, 60, 60), v).iou, 1); });
test('distances proches du calcul direct', () => {
  const b = new Uint8Array(40 * 30), pts = [[3, 4], [30, 7], [18, 25]]; for (const [x, y] of pts) b[y * 40 + x] = 1; const d = distances(b, 40, 30);
  for (let y = 0; y < 30; y++) for (let x = 0; x < 40; x++) { const e = Math.min(...pts.map(p => Math.hypot(p[0] - x, p[1] - y))); assert.ok(Math.abs(d[y * 40 + x] - e) <= .03 * e + 1e-3); }
});
test('scène : un absent est signalé', () => { const ids = new Int32Array(W * H).fill(-1), a = r(20, 20, 60, 60); a.forEach((v, i) => { if (v) ids[i] = 0; }); const s = comparerScene({ a: m(a), b: m(r(70, 10, 80, 20)) }, ids, ['a', 'b'], W, H); assert.deepEqual(s.absents, ['b']); assert.equal(s.elements.a.iou, 1); });
