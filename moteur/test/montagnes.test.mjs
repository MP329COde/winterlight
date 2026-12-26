import test from 'node:test';
import assert from 'node:assert/strict';
import { grouper, montagnes } from '../modele/montagnes.mjs';
import { viseur } from '../modele/nuage.mjs';

const W = 400, H = 225, vue = viseur({ champ: 45, inclinaison: 2, roulis: 0, cap: 0 }, W, H), photo = { width: W, height: H, data: new Uint8Array(W * H * 3) }, plages = [];
// Un sommet au milieu, neige claire en haut, roche sombre en bas.
for (let y = 40; y < 120; y++) { const d = (y - 40) * 2; plages.push(y * W + 200 - d, 2 * d + 1); for (let x = 200 - d; x <= 200 + d; x++) photo.data.set(y < 75 ? [210, 215, 230] : [40, 50, 70], 3 * (y * W + x)); }
const r = () => montagnes({ elements: [{ id: 'relief-1', type: 'relief', aire: 14 }], masques: { 'relief-1': { w: W, h: H, plages } }, vue, photo, W, H, distance: 60 });
test('le sommet tombe là où la photo le montre, loin derrière la scène', () => {
  const [m] = r(), pts = m.pieces.flatMap(p => p.triangles.flat()), haut = pts.reduce((a, b) => b[1] > a[1] ? b : a), q = vue.pixel([haut[0], haut[1] - 1, haut[2]]);
  assert.ok(Math.abs(q[0] - 200) < 6 && Math.abs(q[1] - 40) < 4, `${q}`); assert.ok(pts.every(p => Math.hypot(p[0], p[2]) > 55)); assert.ok(pts.every(p => p.every(Number.isFinite)));
});
test('la neige est au-dessus de la roche, chacune avec sa teinte', () => { const p = r()[0].pieces, y = q => q.triangles.flat().reduce((s, v) => s + v[1], 0) / q.triangles.length / 3, [s, c] = [p[0], p.at(-1)]; assert.ok(c.couleur[0] > 180 && s.couleur[0] < 70); assert.ok(y(c) > y(s)); });
test('un relief minuscule ou vu par la vitre ne fait pas de montagne', () => { assert.equal(montagnes({ elements: [{ id: 'relief-1', type: 'relief', aire: .1 }], masques: { 'relief-1': { w: W, h: H, plages } }, vue, photo, W, H, distance: 60 }).length, 0); });
test('une seule teinte : un seul groupe', () => assert.equal(grouper([[9, 9, 9], [9, 9, 9]]).teintes.filter(Boolean).length, 1));
