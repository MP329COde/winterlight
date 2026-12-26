import test from 'node:test'; import assert from 'node:assert/strict';
import { degrade, mailler, plan, polir } from '../sortie/poli.mjs'; import { viseur } from '../modele/nuage.mjs'; import { versGlb } from '../io/glb.mjs';
const W = 200, H = 150, vue = viseur({ champ: 60, inclinaison: -20, roulis: 0, cap: 0 }, W, H), sol = { w: W, h: H, plages: [80 * W, 70 * W] };
test('le plan retrouve un dégradé exact et refuse des points confondus', () => { const p = []; for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) p.push([x, z, 10 + 2 * x - 3 * z]); assert.ok(plan(p).every((v, i) => Math.abs(v - [10, 2, -3][i]) < 1e-9)); assert.equal(plan([[1, 1, 5], [1, 1, 5]]), null); });
test('un sol bleuté d’un côté et chaud de l’autre garde ses deux teintes, un détail isolé disparaît', () => {
  const data = new Uint8Array(W * H * 3); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) data.set(Math.hypot(i - 150, j - 120) < 4 ? [255, 0, 0] : i < W / 2 ? [150, 170, 190] : [140, 100, 60], 3 * (j * W + i));
  const f = degrade({ width: W, height: H, data }, sol, vue, 0), g = f(-1.5, -3), d = f(1.5, -3); assert.ok(g[2] > g[0] && d[0] > d[2] + 40, `${g} ${d}`); assert.ok(d[1] > 80);
  assert.equal(degrade({ width: W, height: H, data }, { w: W, h: H, plages: [0, 20] }, vue, 0), null);
});
test('la surface polie est maillée régulièrement et son fichier porte trois couleurs par sommet', () => {
  const t = mailler([[[0, 0, 0], [4, 0, 0], [4, 0, 4]], [[0, 0, 0], [4, 0, 4], [0, 0, 4]]], 1); assert.ok(t.length >= 32); assert.ok(Math.abs(t.reduce((s, [a, b, c]) => s + Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) / 2, 0) - 16) < 1e-9);
  const p = polir(t, ([x]) => [100 + x * 20, 120, 180 - x * 30]); assert.ok(p.rugosite < .6 && p.ombres.flat(2).every(v => v >= 0 && v <= 1.0001)); assert.ok(versGlb([{ id: 's', type: 'sol', pieces: [p] }]).includes('COLOR_0'));
});
test('la surface courbe suit une ombre entre deux zones claires', () => {
  // Une bande sombre au sol (x = 0), claire de part et d'autre, entre 2 et 6 de profondeur.
  const data = new Uint8Array(W * H * 3), plages = []; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const q = vue.rayon(i + .5, j + .5); if (q[1] > -.02) continue; const t = -1 / q[1], x = q[0] * t, z = q[2] * t; if (Math.abs(x) > 1.5 || z < -6 || z > -2) continue; plages.push(j * W + i, 1); data.fill(80 + 60 * x * x, 3 * (j * W + i), 3 * (j * W + i) + 3); }
  const f = degrade({ width: W, height: H, data }, { w: W, h: H, plages }, vue, 0), [g, m, d] = [-1.3, 0, 1.3].map(x => f(x, -3)[0]); assert.ok(g > m + 40 && d > m + 40, `${g} ${m} ${d}`);
});
