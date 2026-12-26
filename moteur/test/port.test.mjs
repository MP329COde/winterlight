import test from 'node:test';
import assert from 'node:assert/strict';
import { port } from '../sortie/port.mjs';
import { conifere } from '../sortie/natifs.mjs';
const masque = large => ({ w: 200, h: 200, plages: Array.from({ length: 200 }, (_, y) => { const l = Math.max(1, Math.round(large(y / 200))); return [y * 200 + 100 - (l >> 1), l]; }).flat() });

test('un pin se reconnaît à son tronc nu, un sapin s’élargit jusqu’au pied', () => {
  const pin = port(masque(t => t < .7 ? 80 * Math.sin(Math.PI * (.15 + t)) : 8)); assert.equal(pin.pin, true); assert.ok(Math.abs(pin.nu - .3) < .08, `${pin.nu}`);
  assert.equal(port(masque(t => 5 + 90 * t)).pin, false); assert.equal(port(masque(t => t < .94 ? 5 + 90 * t : 8)).pin, false);
});
test('la cime d’un pin est hissée en haut de son tronc, sans changer sa hauteur', () => {
  const p = conifere({ l: 4, h: 12, graine: 3, nu: .3 }); assert.match(p.params.model, /^pin-/); assert.ok(Math.abs(p.monte - 3.6) < 1e-9); assert.ok(Math.abs(p.monte + p.params.height * p.scale[1] - 12) < .1); assert.ok(p.tronc.h > p.monte); assert.equal(conifere({ l: 4, h: 6, graine: 3 }).tronc, undefined);
});

test('sous la neige, un pin garde sa silhouette de pin', () => { assert.match(conifere({ l: 4, h: 12, graine: 3, nu: .3, givre: true }).params.model, /^pin-/); });

test('un sapin aux branches basses dégagées est relevé sur son tronc', () => { const p = conifere({ l: 4, h: 9, graine: 3, degage: 1.5, givre: true }); assert.equal(p.monte, 1.5); assert.ok(p.tronc.h > 1.5); assert.ok(Math.abs(p.monte + p.params.height * p.scale[1] - 9) < .1); });
test('les branches basses se mesurent là où la photo montre le sol dessous', async () => {
  const { basDuFeuillage } = await import('../modele/dehors.mjs'), vue = { rayon: (u, v) => [(u - 100) / 100, (100 - v) / 100, -1] }, masque = { w: 200, h: 200, plages: Array.from({ length: 90 }, (_, y) => [(y + 20) * 200 + 80, 40]).flat() }, b = { vue, masque, D: 5 };
  const d = basDuFeuillage({ ...b, ouvert: () => true }); assert.ok(Math.abs(d - .5) < .01, String(d)); assert.equal(basDuFeuillage({ ...b, ouvert: () => false }), 0);
});

test('de près, un sapin n’a pas de branche qui dépasse', () => { for (let graine = 0; graine < 12; graine++) assert.ok(!['franges-de-givre', 'ramure-givree', 'neige-en-gradins'].includes(conifere({ l: 4, h: 9, graine, givre: true, loin: 8 }).params.model)); });
