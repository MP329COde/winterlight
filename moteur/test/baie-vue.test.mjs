import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parLaBaie, vuParLaBaie } from '../inventaire/fusion.mjs';
import { compresser } from '../inventaire/masques.mjs';
import { auDela, horsDesVues } from '../modele/interieur.mjs';
import { trierLaBaie } from '../modele/baie-vue.mjs';

const W = 100, H = 100;
const rect = (x0, y0, x1, y1) => { const b = new Uint8Array(W * H); for (let y = y0; y < y1; y++) b.fill(1, y * W + x0, y * W + x1); return compresser(b, W, H); };
const scene = liste => ({ elements: liste.map(([id, type]) => ({ id, type })), masques: Object.fromEntries(liste.map(([id, , m]) => [id, m])) });
const vitres = [['f1', 'fenêtre', rect(5, 10, 45, 90)], ['f2', 'fenêtre', rect(50, 10, 95, 90)]];

test('le paysage enfermé dans les fenêtres dit qu’on est à l’intérieur, un ciel qui déborde non', () => {
  assert.equal(vuParLaBaie(scene([...vitres, ['ciel', 'ciel', rect(10, 15, 40, 40)], ['neige', 'neige au sol', rect(55, 60, 90, 85)]])), true);
  assert.equal(vuParLaBaie(scene([...vitres, ['ciel', 'ciel', rect(0, 0, 100, 30)]])), false);
  assert.equal(vuParLaBaie(scene(vitres)), false);
});

test('un siège vu à travers la baie, au-delà d’elle selon le relief, est un fauteuil de jardin ; devant elle, il reste un siège', () => {
  const inv = scene([...vitres, ['ciel', 'ciel', rect(10, 15, 40, 40)], ['neige', 'neige au sol', rect(55, 60, 90, 85)], ['dehors', 'chaise', rect(55, 55, 70, 80)], ['dedans', 'fauteuil', rect(10, 55, 30, 80)]]);
  parLaBaie(inv);
  const profondeur = { dehors: -5, dedans: -2 }, nuage = { points: id => Array.from({ length: 8 }, () => [0, .5, profondeur[id] ?? -3]) };
  trierLaBaie({ inventaire: inv, nuage, baie: { axe: 2, valeur: -3, ids: new Set(['f1', 'f2']) } });
  const e = id => inv.elements.find(e => e.id === id);
  assert.equal(e('dehors').type, 'fauteuil de jardin');
  assert.equal(e('dedans').type, 'fauteuil');
  assert.equal(e('dedans').par_la_baie, undefined);
});

test('ce qui est au-delà de la baie est éloigné le long des regards : même dessin sur la photo', () => {
  const o = { pieces: [{ triangles: [[[1, 2, -2.9], [1.2, 2, -2.9], [1, 2.2, -2.9]]] }] };
  auDela(o, { axe: 2, valeur: -3 }, -4);
  const [x, y, z] = o.pieces[0].triangles[0][0];
  assert.ok(z <= -3.18 + 1e-9);
  assert.ok(Math.abs(x / -z - 1 / 2.9) < 1e-9 && Math.abs((y - 1) / -z - 1 / 2.9) < 1e-9);
});

test('la main courante du dehors n’est pas un petit bois de la baie', () => {
  assert.deepEqual(horsDesVues({ montants: [1], traverses: [.5, 1.8] }, [[.3, .45, .6]]).traverses, [1.8]);
});
