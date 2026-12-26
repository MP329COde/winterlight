import assert from 'node:assert/strict';
import test from 'node:test';
import { dansGardeCorps, repere, sousToit } from '../modele/poteaux.mjs';

const vue = { rayon: (u, v) => [(u - 500) / 500, (500 - v) / 500, -1] }, base = { vue, W: 1000, H: 1000, plancher: .5 };
test('un poteau au pied caché descend au plancher dans le plan du garde-corps', () => {
  const r = dansGardeCorps({ ...base, boite: [595, 300, 605, 520], gardes: [{ boite: [500, 520, 700, 600], plan: { axe: 2, valeur: -5 } }], pos: [1.2, -6] });
  assert.ok(Math.abs(r.x - 1) < 1e-9 && Math.abs(r.z + 5) < 1e-9 && r.y === .5 && Math.abs(r.h - 2.5) < 1e-9);
});
test('sans garde-corps au bon endroit, rien ne change', () => {
  const g = { boite: [500, 520, 700, 600], plan: { axe: 2, valeur: -5 } };
  assert.equal(dansGardeCorps({ ...base, boite: [595, 100, 605, 300], gardes: [g], pos: [1, -5] }), null);
  assert.equal(dansGardeCorps({ ...base, boite: [595, 300, 605, 520], gardes: [g], pos: [3, -15] }), null);
});
test('le dessous d’un toit en pente, et rien hors du toit', () => {
  const t = repere([[0, 3, 0], [4, 3, 0], [4, 5, -4], [0, 5, -4]]); assert.ok(Math.abs(sousToit(t, 0, [2, -2]) - 4) < 1e-9); assert.ok(sousToit(t, .1, [2, -2]) < 3.9); assert.equal(sousToit(t, 0, [6, -2]), null);
});

test('un versant déduit descend jusqu’au poteau dont sa pente touche le sommet', async () => {
  const { jusquAuPoteau } = await import('../modele/poteaux.mjs'), pan = [[0, 5, -4], [-2, 3, -4], [-2, 3, -8], [0, 5, -8]], pot = (x, h) => ({ x, y: 0, z: -5, l: .2, p: .2, h });
  const r = jusquAuPoteau(pan, [pot(-3, 2.1)], 1); assert.ok(Math.abs(r[1][0] + 3.1) < 1e-9 && Math.abs(r[1][1] - 1.9) < 1e-9); assert.deepEqual(r[0], pan[0]); assert.equal(jusquAuPoteau(pan, [pot(-3, 1)], 1), null); assert.equal(jusquAuPoteau(pan, [pot(-9, 2)], 1), null);
});
test('un poteau ne monte jusqu’au toit que si la photo le montre continuer', async () => {
  const { rejoindre } = await import('../modele/poteaux.mjs'), { viseur } = await import('../modele/nuage.mjs'), W = 200, H = 200, vue = viseur({ champ: 60, inclinaison: 0, roulis: 0, cap: 0 }, W, H), pans = [{ epaisseur: .05, points: [[-1, 3, -4], [1, 3, -4], [1, 3, -6], [-1, 3, -6]] }], p = { x: 0, y: 0, z: -5, h: 1.5, l: .2, p: .2 }, ph = c => ({ width: W, height: H, data: Uint8Array.from({ length: W * H * 3 }, () => c) });
  assert.ok(Math.abs(rejoindre(p, pans, { vue, photo: ph(40), metre: 1, couleur: [40, 40, 40] }) - 2.95) < .01); assert.equal(rejoindre(p, pans, { vue, photo: ph(160), metre: 1, couleur: [40, 40, 40] }), null);
});

test('un poteau porteur monte jusqu’au toit, même s’il en dépasse un peu en diagonale', async () => {
  const { sousLePan } = await import('../modele/poteaux.mjs'), pans = [{ epaisseur: .05, points: [[-1, 3, -4], [1, 3, -4], [1, 3, -6], [-1, 3, -6]] }], p = { y: 0, h: 1.5 };
  assert.ok(Math.abs(sousLePan({ ...p, x: 1.2, z: -3.8 }, pans, 1) - 2.95) < .01); assert.equal(sousLePan({ ...p, x: 4, z: -3.8 }, pans, 1), null);
});

test('un poteau que la photo arrête à la main courante est derrière la rambarde', () => {
  const o = { ...base, gardes: [{ boite: [500, 520, 700, 600], plan: { axe: 2, valeur: -5 } }], pos: [1.2, -6], recul: .2 };
  assert.ok(Math.abs(dansGardeCorps({ ...o, boite: [595, 300, 605, 520] }).z + 5.2) < 1e-9); assert.ok(Math.abs(dansGardeCorps({ ...o, boite: [595, 300, 605, 590] }).z + 5) < 1e-9, 'visible jusqu’en bas : il reste dans le plan');
});
