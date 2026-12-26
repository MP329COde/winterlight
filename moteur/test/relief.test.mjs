import test from 'node:test';
import assert from 'node:assert/strict';
import { clarteLocale, reliefNeige } from '../modele/relief.mjs';
import { hauteurNeige, nappe } from '../modele/neige.mjs';
import { versGlb } from '../io/glb.mjs';
import { viseur } from '../modele/nuage.mjs';
const W = 400, H = 300, vue = viseur({ champ: 50, inclinaison: -20, roulis: 0, cap: 0 }, W, H), sol = { w: W, h: H, plages: [100 * W, 200 * W] };
const photo = trou => ({ width: W, height: H, data: Uint8Array.from({ length: W * H * 3 }, (_, i) => { const p = Math.floor(i / 3), x = p % W, y = Math.floor(p / W); return trou && Math.hypot(x - trou[0], y - trou[1]) < 7 ? 110 : 170; }) });

test('une tache sombre dans la neige devient un creux à sa place, une neige unie reste lisse', () => {
  const r = vue.rayon(200, 200), t = -1 / r[1], x = r[0] * t, y = -r[2] * t, h = reliefNeige({ photo: photo([200, 200]), masques: [sol], vue, metre: .5 });
  assert.ok(h(x, y) < -.02 * .5, `${h(x, y)}`); assert.ok(Math.abs(h(x + 1, y)) < .01); assert.ok(Math.abs(reliefNeige({ photo: photo(null), masques: [sol], vue, metre: .5 })(x, y)) < 1e-6);
});
test('hors de la neige vue, aucun relief n’est inventé', () => { const l = clarteLocale(photo([200, 200]), [sol]); assert.equal(l(200, 40), null); assert.equal(clarteLocale(photo(null), [{ w: W, h: H, plages: [0, 20] }]), null); });
test('le fond d’un creux est plus sombre que la neige autour, et le fichier 3D le porte', () => {
  const creux = (x, y) => -.06 * Math.exp(-((x * x + (y - 3) ** 2) / .02)), n = nappe({ hauteur: hauteurNeige({ relief: creux }) }); let bas = 1, haut = 0;
  n.triangles.forEach((t, i) => t.forEach((p, j) => { if (Math.hypot(p[0], p[2] + 3) < .08) bas = Math.min(bas, n.ombres[i][j]); if (Math.hypot(p[0] - 1.5, p[2] + 3) < .2) haut = Math.max(haut, n.ombres[i][j]); }));
  assert.ok(bas < haut - .15, `${bas} ${haut}`); const o = { id: 'n', type: 'neige', pieces: [{ couleur: [200, 210, 230], ...n }] }, glb = versGlb([o]); assert.ok(glb.toString('latin1', 0, 2000).includes('COLOR_0') || glb.includes('COLOR_0'));
});

test('la maille fine reste légère et ses sommets sont partagés', () => {
  const n = nappe({ hauteur: hauteurNeige({}), fin: 34, anneaux: 190 }), glb = versGlb([{ id: 'n', type: 'neige', pieces: [{ couleur: [200, 210, 230], ...n }] }]); assert.ok(n.triangles.length < 85000, `${n.triangles.length}`); assert.ok(glb.length < n.triangles.length * 108 / 2.5, `${glb.length}`); // 108 octets par triangle si rien n'était partagé
});
test('le sol fait le tour de la caméra sans grand triangle qui le traverse', () => {
  for (const o of [{}, { fin: 34, anneaux: 190 }]) { const n = nappe({ hauteur: hauteurNeige({}), ...o }); assert.ok(n.triangles.some(t => t.some(p => p[2] > 20)), 'derrière'); for (const t of n.triangles) { const l = t.map(p => Math.hypot(p[0], p[2])), a = Math.max(...l), c = Math.max(...t.map((p, i) => Math.hypot(p[0] - t[(i + 1) % 3][0], p[2] - t[(i + 1) % 3][2]))); assert.ok(c < Math.max(1, a * .3), `${c} à ${a}`); } }
});

test('une zone de neige ternie est plus sombre dans la scène, sans creux ni détail recopié', () => {
  const ph = photo(null); for (let y = 200; y < H; y++) for (let x = 0; x < 200; x++) ph.data.fill(110, 3 * (y * W + x), 3 * (y * W + x) + 3); const f = reliefNeige({ photo: ph, masques: [sol], vue, metre: .5 }), au = (px, py) => { const r = vue.rayon(px, py), t = -1 / r[1]; return [r[0] * t, -r[2] * t]; };
  assert.ok(f.ton(...au(80, 260)) < .6); assert.ok(f.ton(...au(330, 260)) > .95); assert.ok(Math.abs(f(...au(80, 260))) < 1e-6); assert.equal(f.ton(0, -5), 1);
});
test('l’ondulation du sol ne se répète pas', async () => {
  const { onde } = await import('../modele/neige.mjs'), l = Array.from({ length: 400 }, (_, i) => onde(i * .25, 2)), m = l.reduce((a, b) => a + b) / l.length, v = l.reduce((a, b) => a + (b - m) ** 2, 0); assert.ok(l.every(x => Math.abs(x) <= 1));
  for (let d = 24; d < 200; d++) { let s = 0; for (let i = 0; i + d < 400; i++) s += (l[i] - m) * (l[i + d] - m); assert.ok(s / v < .75, `décalage ${d}`); }
});

test('la neige s’arrête sous les pieds de terrasse que la photo montre', async () => {
  const { hautButte } = await import('../modele/neige.mjs'); assert.ok(Math.abs(hautButte(1, [{ vu: .02, distance: 10 }, { vu: .03, distance: 10 }, { vu: .025, distance: 10 }]) - .75) < 1e-9); assert.equal(hautButte(1, []), 1); assert.equal(hautButte(1, [{ vu: .5, distance: 10 }]), 1, 'un poteau de façade n’est pas un pied');
});
