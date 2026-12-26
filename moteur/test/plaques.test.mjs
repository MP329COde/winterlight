import test from 'node:test';
import assert from 'node:assert/strict';
import { plaquesNeige, separer } from '../sortie/plaques.mjs';
import { viseur } from '../modele/nuage.mjs';
const W = 400, H = 300, vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, W, H), plein = { w: W, h: H, plages: [0, W * H] }, pan = { points: [[-3, .2, -4], [3, .2, -4], [3, .8, -7], [-3, .8, -7]] };
const inventaire = { elements: [{ id: 'n', type: 'neige au sol', aire: 9, couleur: '#b0bcd4' }], masques: {} };
const photo = f => ({ width: W, height: H, data: Uint8Array.from({ length: W * H * 3 }, (_, i) => { const p = Math.floor(i / 3); return f(p % W, Math.floor(p / W))[i % 3]; }) }), tole = [50, 66, 93], neige = [180, 192, 214];

test('une plaque de neige sur un toit garde sa place et sa forme', () => {
  const r = plaquesNeige(pan, plein, { photo: photo((x, y) => x > 150 && x < 250 && y > 200 && y < 240 ? neige : tole), inventaire, vue }); assert.equal(r.length, 1);
  const px = r[0].points.map(p => vue.pixel([p[0], p[1] - 1, p[2]])); assert.ok(Math.abs(Math.min(...px.map(p => p[0])) - 150) < 6); assert.ok(Math.abs(Math.max(...px.map(p => p[0])) - 250) < 6);
});
test('un reflet du ciel sur la tôle n’est pas de la neige', () => {
  assert.equal(plaquesNeige(pan, plein, { photo: photo((x, y) => y > 220 ? [78, 98, 135] : tole), inventaire, vue }).length, 0); assert.equal(plaquesNeige(pan, plein, { photo: photo(() => tole), inventaire, vue }).length, 0);
});
test('le seuil passe entre les deux clartés', () => { const s = separer([...Array(50).fill(.2), ...Array(50).fill(.8)]); assert.ok(s > .2 && s <= .8); });
