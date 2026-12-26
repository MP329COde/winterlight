import test from 'node:test'; import assert from 'node:assert/strict'; import { rivage } from '../modele/dehors.mjs';
test('les îlots de neige sur la glace disparaissent ; la rive boisée et ses petits trous restent', () => {
  const W = 200, H = 100, terre = new Uint8Array(W * H), eau = new Uint8Array(W * H), racines = new Uint8Array(W * H), rect = (m, a, b, c, d) => { for (let y = b; y < d; y++) m.fill(1, y * W + a, y * W + c); };
  rect(terre, 0, 20, 200, 35); rect(racines, 0, 20, 200, 24); rect(terre, 40, 60, 70, 66); rect(terre, 100, 97, 110, 100); rect(eau, 90, 28, 91, 29);
  const r = rivage({ terre, eau, racines, W, H, r: 2 }); assert.equal(r[27 * W + 100], 1); assert.equal(r[28 * W + 90], 1, 'le trou d’un pixel est rebouché'); assert.equal(r[62 * W + 50], 0, 'îlot'); assert.equal(r[98 * W + 105], 0, 'éclat du bas'); assert.equal(r[50 * W + 100], 0);
});
