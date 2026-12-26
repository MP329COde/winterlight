import test from 'node:test';
import assert from 'node:assert/strict';
import { quadrillage } from '../modele/interieur.mjs';
const v = (a, b, bas, haut) => ({ a, b, bas, haut }), baie = v(0, 4, 0, 3);

test('les barres d’une baie prolongent l’espace entre ses vitres jusqu’en haut', () => {
  const q = quadrillage(baie, [v(.05, 1.95, .05, 1.95), v(2.05, 3.95, .05, 1.95)]);
  assert.equal(q.length, 1); const [a, b, c, d] = q[0]; assert.ok(a < 2 && b > 2 && b - a < .1); assert.deepEqual([c, d], [0, 3]);
});
test('une barre s’arrête devant une vitre qu’elle couperait', () => {
  const q = quadrillage(baie, [v(.05, 1.95, .05, 1.95), v(2.05, 3.95, .05, 1.95), v(.05, 3.95, 2.05, 2.95)]), montant = q.find(r => r[1] - r[0] < .1 && r[0] > 1.9);
  assert.ok(montant && montant[3] <= 2.05); assert.ok(q.some(([a, b, c, d]) => a === 0 && b === 4 && c < 2 && d > 2 && d - c < .1));
});
test('une ligne vue près d’une barre connue ne la double pas', () => {
  const vitres = [v(.05, 1.95, .05, 1.95), v(2.05, 3.95, .05, 1.95)];
  assert.equal(quadrillage(baie, vitres, { montants: [2.03] }).length, 1); assert.equal(quadrillage(baie, vitres, { traverses: [2.5] }).length, 2);
});

test('un plafond coupé par un poteau garde ses deux morceaux', async () => {
  const { contourEntier } = await import('../modele/interieur.mjs'), { compresser } = await import('../inventaire/masques.mjs'), w = 100, h = 50, b = new Uint8Array(w * h);
  for (let y = 5; y < 20; y++) for (let x = 10; x < 95; x++) if (x < 60 || x > 65) b[y * w + x] = 1; const c = contourEntier({ contour: [[100, 100]] }, compresser(b, w, h)), X = c.map(p => p[0]); assert.ok(Math.min(...X) <= 110 && Math.max(...X) >= 930); assert.deepEqual(contourEntier({ contour: [[1, 2]] }, null), [[1, 2]]);
});

test('un plafond ne passe pas derrière le mur où on le voit finir', async () => {
  const { sousLeMur } = await import('../modele/interieur.mjs'); assert.ok(Math.abs(sousLeMur(2.07, [2.7, 2.3, 1.71, 1.8]) - 1.71) < .05); assert.equal(sousLeMur(2, [2.4, 2.2, 2.1]), null); assert.equal(sousLeMur(3, [1.5, 1.6, 1.7]), null);
});

test('un plafond coupé par une poutre se partage au milieu, de mur à mur', async () => {
  const { partager, horsCadre } = await import('../modele/interieur.mjs'), a = [-4, -3, -2, -1], b = [-10, -8, -6, -5]; const [p, q] = partager([a, b], [-14, 0]); assert.equal(p[1], 0); assert.equal(q[0], -14); assert.equal(p[0], q[1]); assert.ok(p[0] > -6 && p[0] < -3);
  assert.equal(partager([[-6, -1], [-7, -2]], [-14, 0]), null); assert.deepEqual(horsCadre([[0, 500], [1000, 20]]), [[-60, 500], [1060, 20]]);
});
test('un plafond bas caché par un tuyau continue jusqu’au mur, un bord libre reste un bord', async () => {
  const { jusquAuMur } = await import('../modele/interieur.mjs'), e = { id: 'p', type: 'plafond', contour: [[300, 100], [900, 100], [900, 300], [300, 300]] }, q = [[-3, 5], [2, 5], [2, 12], [-3, 12]], tuyau = { type: 'conduit', boite: [260, 0, 298, 600] };
  assert.deepEqual(jusquAuMur(e, q, [e, tuyau], [[-4, 5]]), [[-4, 5], [-4, 12]]); assert.deepEqual(jusquAuMur(e, q, [e], [[-4, 5]]), []); assert.deepEqual(jusquAuMur(e, q, [e, { ...tuyau, type: 'mur' }], [[-4, 5]]), []); assert.deepEqual(jusquAuMur(e, q, [e, tuyau], [[-9, 5]]), []);
});

test('une fenêtre plus loin, dans le pan d’un mur plus proche, lui est percée : le mur ne la cache pas', async () => {
  const { baiesDerriere } = await import('../modele/interieur.mjs'), fen = { id: 'fenetre-2', type: 'fenêtre', boite: [518.5, 222, 635, 632.3] }, pres = { axe: 2, valeur: -4.28, faces: [{ e: { id: 'mur-2', boite: [493, 161.6, 667.5, 690.1] } }] }, loin = { axe: 2, valeur: -4.6, faces: [{ e: fen }] };
  assert.deepEqual(baiesDerriere(pres, [pres, loin], [fen], []), [fen]); assert.deepEqual(baiesDerriere(loin, [pres, loin], [fen], []), []);
  assert.deepEqual(baiesDerriere({ ...pres, valeur: -4.6 * .99 }, [{ ...pres, valeur: -4.6 * .99 }, loin], [fen], []), []);
});

