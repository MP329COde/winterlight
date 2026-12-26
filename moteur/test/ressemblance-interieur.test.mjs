import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plancherDeMezzanine } from '../modele/etage.mjs';
import { cadreBois } from '../modele/lineaires.mjs';
import { etages } from '../sortie/dehors-vitres.mjs';
import { SIEGES } from '../modele/fabriques/sieges.mjs';

// Une vue de face où l'unité vaut 100 pixels ; la baie va de x = 100 à 300 et de y = 100 à 300.
const W = 400, H = 400, vue = { pixel: p => [p[0] * 100, -p[1] * 100] }, forme = { a: 1, b: 3, bas: -2, haut: 0 };
const photo = couleur => { const data = new Uint8Array(W * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set(couleur(x, y), 3 * (y * W + x)); return { width: W, data }; };
const autour = (cadre, l) => (x, y) => { const d = Math.min(x - 100, 300 - x, y - 100, 300 - y); return d >= l ? [190, 200, 215] : d >= -l ? cadre : [120, 80, 50]; };
const lire = p => cadreBois({ photo: p, forme, axe: 2, valeur: -1, vue, W, H });

test('cadre de bois : chaud au bord d’une vitre froide, sa teinte est lue', () => {
  const r = lire(photo(autour([160, 100, 60], 4)));
  assert.ok(r.part > .9);
  assert.deepEqual(r.couleur, [120, 75, 45]);
});

test('cadre sombre : un mur en bois autour ne le fait pas passer pour du bois', () => {
  assert.equal(lire(photo(autour([30, 30, 32], 4))), null);
});

test('mezzanine : la rive s’échancre autour d’un sapin qui monte plus haut qu’elle', () => {
  const garde = { type: 'garde-corps', ligne: { plan: { axe: 2, valeur: -5 }, points: [[-1.5, 3, -5], [1.5, 3, -5]] }, pieces: [{ couleur: [90, 60, 40] }] };
  const piece = { etendue: [[-2, 2], [0, 6], [-7, 0]], metre: 1 };
  assert.equal(plancherDeMezzanine([garde], piece).dalle.contour.length, 4);
  const sapin = { type: 'sapin décoré', volume: { x: 0, y: 0, z: -5.2, l: 1.8, p: 1.8, h: 3.6 } };
  const c = plancherDeMezzanine([garde, sapin], piece).dalle.contour;
  assert.equal(c.length, 8);
  assert.ok(c.filter(p => Math.abs(p[0]) < .5 && -p[1] <= -5.2).length === 2, 'la rive recule derrière le tronc');
});

test('sapin derrière une vitre : des étages serrés, plus fins, dans la même hauteur', () => {
  const v = { x: 0, y: 0, z: 0, l: 1, h: 2 }, gros = etages(v), fin = etages(v, true, 14), haut = f => Math.max(...f.sombre.flat().map(p => p[1]));
  assert.equal(fin.sombre.length, gros.sombre.length / 8 * 14);
  assert.ok(haut(fin) <= 2 + 1e-9 && haut(fin) > 1.8);
});

test('canapé d’angle : le dos est fait de modules séparés par des joints, sans sortir de ses cotes', () => {
  const [structure] = SIEGES['canapé d’angle à droite']({ l: 2.8, h: .8, p: 2.2, couleur: [200, 190, 170] }), pts = structure.triangles.flat();
  const xs = [...new Set(pts.filter(p => p[2] < -1.09 && p[1] > .5).map(p => Math.round(p[0] * 1000) / 1000))];
  assert.ok(xs.some(x => Math.abs(x + .4727) < .05) && xs.some(x => Math.abs(x - .4607) < .05));
  assert.ok(Math.min(...pts.map(p => p[0])) >= -1.4 - 1e-6 && Math.max(...pts.map(p => p[0])) <= 1.4 + 1e-6);
});
