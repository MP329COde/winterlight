import test from 'node:test';
import assert from 'node:assert/strict';
import { adosser, dansLeFoyer, pendre } from '../modele/accrocher.mjs';

const mur = { axe: 0, valeur: -10, contour: [[-20, 0], [-2, 0], [-2, 3], [-20, 3]] };
test('une cheminée tournée de travers s’aligne sur la façade derrière elle, contre le mur', () => {
  const v = { x: -9.3, y: .5, z: -8, l: 1.4, h: 1.5, p: .7, lacet: -26 }, r = adosser(v, [mur], .5);
  assert.equal(r.lacet, 90); assert.ok(Math.abs(Math.abs(r.x) + r.p / 2 - 10) < .02); assert.ok(Math.abs(r.x / r.z - v.x / v.z) < 1e-9);
  const vue = (q, a) => { const d = a * Math.PI / 180 - Math.atan2(-q.x, -q.z); return (q.l * Math.abs(Math.cos(d)) + q.p * Math.abs(Math.sin(d))) / Math.hypot(q.x, q.z); }; assert.ok(Math.abs(vue({ ...v, ...r }, 90) - vue(v, -26)) < 1e-6);
});
test('sans façade derrière elle, la cheminée ne bouge pas', () => { assert.equal(adosser({ x: -3, y: 0, z: -8, l: 1, h: 1, p: .5, lacet: 10 }, [mur], .5), null); });
test('le feu reste dans l’ouverture', () => {
  const v = { x: 0, z: -10, l: 2, p: 1, lacet: 0 }, a = dansLeFoyer(v, [0, 0, -1]), b = dansLeFoyer(v, [.5, 0, -1]); assert.ok(Math.abs(a.x) < 1e-9 && a.z > -10 && a.z < -9.5); assert.ok(Math.abs(b.x - .4) < 1e-9);
});
test('le haut du fil touche le plafond et donne la distance de la suspension', () => {
  const rayon = (u, v) => [(u - 500) / 1000, (500 - v) / 1000, -1], p = { boite: [490, 400, 510, 480], plafonds: [{ valeur: 2, boite: [0, 300, 1000, 450] }], rayon, ouverture: .02 };
  const v = pendre({ ...p, D: 12 }); assert.ok(Math.abs(v.z + 10) < 1e-6 && Math.abs(v.y + v.h - 2) < 1e-6 && Math.abs(v.y - 1.2) < 1e-6 && Math.abs(v.l - .2) < 1e-6); assert.equal(pendre({ ...p, D: 40 }), null);
});

test('un conduit évasé au plafond a une rosace, un tuyau droit n’en a pas', async () => {
  const { rosaceDe } = await import('../modele/accrocher.mjs'), masque = f => ({ w: 100, h: 100, plages: Array.from({ length: 100 }, (_, y) => [y * 100 + 50 - f(y) / 2, f(y)]).flat() });
  assert.equal(rosaceDe(masque(() => 10)), null); const r = rosaceDe(masque(y => y < 6 ? 20 : 10)); assert.ok(Math.abs(r.l - 2) < 1e-9 && Math.abs(r.h - .06) < 1e-9); assert.equal(rosaceDe(masque(y => y > 94 ? 30 : 10)), null);
});
test('une lampe ajourée pend au plafond même si le relief lit le mur du fond à travers elle', async () => {
  const { pendre } = await import('../modele/accrocher.mjs'), o = { boite: [490, 200, 510, 300], plafonds: [{ valeur: 1.5, boite: [0, 0, 1000, 400] }], rayon: (u, v) => [0, (500 - v) / 1000, -1], ouverture: .05 }; // le fil touche le plafond à 1,67
  assert.ok(Math.abs(pendre({ ...o, D: 1.67 * 2.2 }).z + 1.67) < .01); assert.equal(pendre({ ...o, D: 1.67 / 2.2 }), null);
});
