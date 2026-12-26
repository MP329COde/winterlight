// Trois règles générales de ressemblance dehors : neige détourée sur la glace, auvent sur ses poteaux, bois profond.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compresser } from '../inventaire/masques.mjs';
import { neigeDetouree } from '../modele/banquise.mjs';
import { auventPorche } from '../modele/auvent.mjs';
import { arrierePlan } from '../modele/dehors.mjs';

const W = 100, H = 100, masque = f => compresser(Uint8Array.from({ length: W * H }, (_, i) => f(i % W, Math.floor(i / W)) ? 1 : 0), W, H);
// Caméra à hauteur 1, horizontale, qui regarde vers −z.
const vue = { rayon: (u, v) => [(u - W / 2) / 100, (H / 2 - v) / 100, -1], pixel: p => p[2] < 0 ? [W / 2 + 100 * p[0] / -p[2], H / 2 - 100 * (p[1] - 1) / -p[2]] : null };

test('la neige détourée sur le lac fait foi seulement si elle est plus claire que la glace nue', () => {
  const eau = masque((u, v) => v >= 50), neige = masque((u, v) => v >= 80), data = new Uint8Array(W * H * 3).fill(60);
  data.fill(200, 80 * W * 3);
  const bits = neigeDetouree({ photo: { width: W, height: H, data }, masque: eau, sol: neige });
  assert.equal(bits[90 * W + 5], 1); assert.equal(bits[60 * W + 5], 0);
  assert.equal(neigeDetouree({ photo: { width: W, height: H, data: new Uint8Array(W * H * 3).fill(120) }, masque: eau, sol: neige }), null);
  assert.equal(neigeDetouree({ photo: { width: W, height: H, data }, masque: eau, sol: eau }), null);
});

test('un auvent va du mur à la ligne de ses poteaux, devant le mur', () => {
  const toit = { boite: [390, 390, 610, 420] }, poteaux = [-1, 1].map((x, i) => ({ x, z: -10, boite: [i ? 580 : 400, 420, i ? 600 : 420, 600] })), murs = [{ axe: 2, valeur: -12 }];
  const pts = auventPorche({ toit, poteaux, murs, vue, W, H, metre: 1 });
  assert.equal(pts.length, 4); assert.ok(pts[0][2] > -10 && pts[0][2] < -9.8, 'bord avant aux poteaux'); assert.equal(pts[2][2], -12);
  assert.ok(pts[2][1] > pts[0][1], 'le pan monte vers le mur');
  assert.equal(auventPorche({ toit, poteaux: poteaux.slice(0, 1), murs, vue, W, H, metre: 1 }), null);
});

test('le bois gagne des arbres derrière ceux reconnus, et rien sans forêt', () => {
  const masques = { f: masque((u, v) => v >= 10 && v < 50), a: masque((u, v) => u >= 40 && u < 60 && v >= 10 && v < 55) };
  const elements = [{ id: 'f', type: 'forêt', couleur: '#304050' }, { id: 'a', type: 'conifère' }], objets = [{ id: 'a', type: 'conifère', volume: { x: 0, y: 0, z: -20, l: 3, h: 8 } }];
  const fond = arrierePlan({ elements, masques, objets, vue, W, H });
  assert.ok(fond.length > 20);
  for (const o of fond) { const [u] = vue.pixel([o.volume.x, 1, o.volume.z]); if (u > 40 && u < 60) assert.ok(Math.hypot(o.volume.x, o.volume.z) > 20, 'derrière l’arbre reconnu'); }
  assert.deepEqual(arrierePlan({ elements: elements.slice(1), masques, objets, vue, W, H }), []);
});
