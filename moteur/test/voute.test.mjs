import test from 'node:test';
import assert from 'node:assert/strict';
import { cielFranc, creerVoute } from '../sortie/voute.mjs';
import { viseur } from '../modele/nuage.mjs';

const W = 320, H = 180, camera = { champ: 50, inclinaison: 8, roulis: 0, cap: 0 }, vue = viseur(camera, W, H), horizon = { zenithColor: '#405070', horizonColor: '#8090a8', glowColor: '#000000' };
// Ciel gris-bleu, rose à droite ; un arbre noir au milieu, hors du masque.
const photo = { width: W, height: H, data: new Uint8Array(W * H * 3) }, plages = []; for (let y = 0; y < 90; y++) for (let x = 0; x < W; x++) photo.data.set(x > 150 && x < 170 ? [0, 0, 0] : x > 220 ? [200, 140, 150] : [90, 110, 150], 3 * (y * W + x)); for (let y = 0; y < 90; y++) plages.push(y * W, 151, y * W + 170, W - 170);
const masque = { w: W, h: H, plages };
test('un pixel au bord d’un arbre n’est pas du ciel, un pixel au bord de l’image en est', () => { const f = cielFranc(masque, 3); assert.equal(f[40 * W + 149], 0); assert.equal(f[40 * W + 100], 1); assert.equal(f[40 * W], 1); assert.equal(f[88 * W + 100], 0); });
test('la voûte est rose d’un seul côté et ne garde aucune trace de l’arbre', () => {
  const v = creerVoute({ photo, masque, vue, horizon, contraste: 1 }), { w, h, data } = v.image, c = (a, e) => { const i = Math.floor(a * w), j = Math.floor(e * h); return [...data.slice(3 * (j * w + i), 3 * (j * w + i) + 3)]; }, milieu = [.42, .5, .58].map(a => c(a, .5));
  assert.ok(c(.72, .5)[0] > c(.3, .5)[0] + 50); for (const m of milieu) assert.ok(m[2] > 90, `${m}`); assert.equal(v.uv.length, v.triangles.length);
});
test('trop peu de ciel : pas de voûte', () => assert.equal(creerVoute({ photo, masque: { w: W, h: H, plages: [0, 200] }, vue, horizon }), null));
