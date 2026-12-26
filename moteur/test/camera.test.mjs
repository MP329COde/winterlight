// La caméra est retrouvée sur des vues dont on connaît la réponse : arêtes bruitées, feuillage, pente de toit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chercherCamera, projeter, focale, axes } from '../mesures/camera.mjs';
import { detecterSegments } from '../mesures/segments.mjs';
import { creerImage, polygone } from '../io/dessin.mjs';

const W = 1344, H = 756;
const suite = graine => () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };

export function vue(camera, { bruit = .5, parasites = 80, graine = 7 } = {}) {
  const r = suite(graine), n = () => (r() + r() + r() - 1.5) * bruit * 1.6, out = [];
  const arete = (p, q) => {
    const a = projeter(camera, p, W, H), b = projeter(camera, q, W, H);
    if (!a || !b || [a, b].some(([x, y]) => x < 0 || y < 0 || x > W || y > H)) return;
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 25) out.push({ a: [a[0] + n(), a[1] + n()], b: [b[0] + n(), b[1] + n()] });
  };
  // Une maison devant la caméra : centre dans l'axe, 13 m plus loin, tournée selon le cap.
  const c = Math.cos(camera.cap * Math.PI / 180), s = Math.sin(camera.cap * Math.PI / 180), cx = 13 * s, cz = -13 * c;
  for (const [dx, dz, l, p, y0, y1] of [[0, 0, 5, 4, -1.6, 2.5], [2, 1, 2.5, 4.6, -1.6, 1.2]]) {
    for (let y = y0; y <= y1; y += .55) for (const e of [-1, 1]) { arete([cx + dx - l, y, cz + dz + e * p], [cx + dx + l, y, cz + dz + e * p]); arete([cx + dx + e * l, y, cz + dz - p], [cx + dx + e * l, y, cz + dz + p]); }
    for (let t = -1; t <= 1; t += .25) for (const e of [-1, 1]) { arete([cx + dx + t * l, y0, cz + dz + e * p], [cx + dx + t * l, y1, cz + dz + e * p]); arete([cx + dx + e * l, y0, cz + dz + t * p], [cx + dx + e * l, y1, cz + dz + t * p]); }
    for (const e of [-1, 1]) { arete([cx + dx - l, y1, cz + dz + e * p], [cx + dx, y1 + 3, cz + dz + e * p]); arete([cx + dx + l, y1, cz + dz + e * p], [cx + dx, y1 + 3, cz + dz + e * p]); }
  }
  for (let i = 0; i < parasites; i++) { const x = r() * W, y = r() * H, t = r() * Math.PI, l = 28 + r() * 40; out.push({ a: [x, y], b: [x + Math.cos(t) * l, y + Math.sin(t) * l] }); }
  return out;
}

test('axes : repère droit et orthonormé', () => {
  const [X, Y, Z] = axes({ inclinaison: 12, roulis: -3, cap: 28 }), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  for (const v of [X, Y, Z]) assert.ok(Math.abs(dot(v, v) - 1) < 1e-9);
  assert.ok(Math.abs(dot(X, Y)) + Math.abs(dot(Y, Z)) + Math.abs(dot(X, Z)) < 1e-9);
  assert.ok(axes({ inclinaison: 0, roulis: 0, cap: 0 })[1][1] === 1);
  // Vers le haut : le point droit devant descend dans l'image.
  assert.ok(projeter({ champ: 40, inclinaison: 10, roulis: 0, cap: 0 }, [0, 0, -5], W, H)[1] > H / 2);
});

for (const vraie of [
  { champ: 34, inclinaison: -4, roulis: 0, cap: 32 }, { champ: 47, inclinaison: 3, roulis: .8, cap: -25 },
  { champ: 60, inclinaison: -9, roulis: -1, cap: 40 }, { champ: 26, inclinaison: 2, roulis: 0, cap: 20 }
]) test(`caméra retrouvée : champ ${vraie.champ}°, cap ${vraie.cap}°`, async () => {
  const { camera, hypotheses, incertitude } = await chercherCamera(vue(vraie), W, H);
  assert.ok(hypotheses.length >= 10, `${hypotheses.length} hypothèses`);
  const dit = JSON.stringify({ camera, incertitude });
  assert.ok(Math.abs(camera.champ - vraie.champ) < 3, dit);
  assert.ok(Math.abs(camera.inclinaison - vraie.inclinaison) < 1, dit);
  assert.ok(Math.abs(camera.roulis - vraie.roulis) < .7, dit);
  assert.ok(Math.abs(((camera.cap - vraie.cap + 45) % 90 + 90) % 90 - 45) < 2, dit);
});

test('même entrée, même réponse', async () => {
  const s = vue({ champ: 40, inclinaison: 0, roulis: 0, cap: 30 });
  const [a, b] = [await chercherCamera(s, W, H, { tirages: 4 }), await chercherCamera(s, W, H, { tirages: 4 })];
  assert.deepEqual(a, b);
});

test('image sans arête : une réponse prudente, pas une panne', async () => {
  const { camera, hypotheses } = await chercherCamera([], W, H, { tirages: 2 });
  assert.ok(camera.champ > 30 && camera.champ < 55 && !camera.erreur && hypotheses.length >= 10);
  assert.ok(Number.isFinite(focale(camera.champ, H)));
});

test('segments : bords d’un quadrilatère à moins d’un pixel', () => {
  const image = creerImage(400, 300, [30, 34, 50]), coins = [[60, 50], [330, 80], [310, 250], [80, 220]];
  polygone(image, coins, [180, 150, 90]);
  const g = { width: 400, height: 300, data: new Float32Array(400 * 300) };
  for (let i = 0; i < g.data.length; i++) g.data[i] = .299 * image.data[3 * i] + .587 * image.data[3 * i + 1] + .114 * image.data[3 * i + 2];
  const s = detecterSegments(g);
  coins.forEach((p, i) => {
    const q = coins[(i + 1) % 4], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const d = r => Math.abs((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / l;
    assert.ok(s.some(({ a, b, longueur }) => longueur > l * .85 && d(a) < 1.2 && d(b) < 1.2), `côté ${i}`);
  });
});
