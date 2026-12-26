// Ce qu'un détecteur nomme d'un bloc et que le moteur sépare, et ce qui porte les petits objets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inventorier, lireLigne } from '../inventaire/fusion.mjs';

const W = 400, H = 300;
const zone = (...rects) => { const plages = []; for (let y = 0; y < H; y++) for (const [x0, y0, x1, y1] of rects.toSorted((a, b) => a[0] - b[0])) if (y >= y0 && y < y1) plages.push(y * W + x0, x1 - x0); return plages; };
const d = (mot, score, ...rects) => lireLigne({ mot, vue: [0, 0, W, H], elements: [{ score, boite: null, plages: zone(...rects) }] }, { taille: [W, H], outil: 'SAM 3' });
const unie = v => ({ width: W, height: H, data: new Uint8Array(W * H * 3).fill(v) });
const faire = (dets, lieu, photo = unie(128)) => inventorier(dets.flat(), photo, { lieu }).elements;
const types = l => l.map(e => e.type).sort();

test('un fragment moins sûr du même fauteuil n’est pas un second fauteuil', () => {
  assert.equal(faire([d('outdoor wooden chair', .85, [100, 100, 160, 180]), d('outdoor wooden chair', .6, [100, 100, 130, 125]), d('outdoor wooden chair', .8, [200, 100, 260, 180])], 'dehors').length, 2);
});
test('porte pleine et vitres latérales séparées', () => {
  const l = faire([d('glass door', .6, [100, 100, 200, 250]), d('door', .85, [125, 100, 175, 250])], 'dehors');
  assert.deepEqual(types(l), ['fenêtre', 'fenêtre', 'porte']);
  assert.ok(l.filter(e => e.type === 'fenêtre').every(e => e.variante === 'latérale'));
});
test('poêle et conduit séparés, foyer en double écarté', () => {
  const l = faire([d('wood stove', .8, [190, 0, 210, 150], [160, 150, 240, 280]), d('fireplace', .6, [165, 160, 235, 230])], 'dedans');
  assert.deepEqual(types(l), ['conduit', 'poêle']);
  assert.equal(l.find(e => e.type === 'conduit').parent, 'poele-1');
});
test('un poêle bas sans conduit visible reste entier', () => assert.deepEqual(types(faire([d('wood stove', .8, [160, 150, 240, 280])], 'dedans')), ['poêle']));
test('coussins sur leur canapé, plaid du panier dans son panier', () => {
  const l = faire([d('floor', .9, [0, 200, W, H]), d('sofa', .95, [40, 120, 200, 260]), d('throw pillow', .9, [70, 110, 110, 150]), d('basket', .9, [260, 200, 320, 260]), d('blanket', .9, [265, 180, 315, 200])], 'dedans');
  assert.equal(l.find(e => e.type === 'coussin').pose_sur, 'canape-1');
  assert.equal(l.find(e => e.type === 'plaid').pose_sur, 'panier-1');
});
test('caillou clair au milieu de l’eau : glace ; sombre : rocher ; clair sur la terre : rocher', () => {
  const photo = unie(80), peindre = (v, [x0, y0, x1, y1]) => { for (let y = y0; y < y1; y++) photo.data.fill(v, 3 * (y * W + x0), 3 * (y * W + x1)); };
  peindre(170, [100, 200, 120, 212]); peindre(30, [200, 200, 220, 212]); peindre(170, [100, 60, 120, 72]);
  const l = faire([d('lake', .9, [0, 150, W, H]), d('ground', .9, [0, 0, W, 150]), d('rock', .8, [100, 200, 120, 212]), d('rock', .8, [200, 200, 220, 212]), d('rock', .8, [100, 60, 120, 72])], 'dehors', photo);
  assert.equal(l.filter(e => e.type === 'bloc de glace').length, 1);
  assert.equal(l.filter(e => e.type === 'rocher').length, 2);
});
