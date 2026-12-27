import { test } from 'node:test'; import assert from 'node:assert/strict'; import { inventorier, lireLigne } from '../inventaire/fusion.mjs';
const W = 400, H = 300, photo = { width: W, height: H, data: new Uint8Array(W * H * 3).fill(128) };
const ligne = (mot, x0, y0, x1, y1) => { const plages = []; for (let y = y0; y < y1; y++) plages.push(y * W + x0, x1 - x0); return { mot, vue: [0, 0, W, H], elements: [{ score: .8, plages }] }; };
const lire = (...l) => l.flatMap(x => lireLigne(x, { taille: [W, H], outil: 'SAM 3' }));
test('un « porche » au contour de la maison entière n’est pas un plancher : la maison reste seule', () => {
  const types = l => inventorier(lire(...l), photo, { lieu: 'dehors' }).elements.map(e => e.type);
  assert.ok(!types([ligne('house', 0, 0, 220, 300), ligne('porch', 0, 0, 225, 300)]).includes('porche'));
  assert.ok(types([ligne('house', 0, 0, 220, 300), ligne('porch', 20, 230, 215, 295)]).includes('porche'));
});
