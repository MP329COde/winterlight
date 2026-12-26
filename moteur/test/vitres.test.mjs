import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inventorier, lireLieu, lireLigne } from '../inventaire/fusion.mjs';

const W = 400, H = 300;
function rect(x0, y0, x1, y1) {
  const plages = [];
  for (let y = y0; y < y1; y++) plages.push(y * W + x0, x1 - x0);
  return { w: W, h: H, plages };
}
const d = (mot, score, r) => lireLigne({ mot, vue: [0, 0, W, H], elements: [{ score, boite: null, plages: r.plages }] }, { taille: [W, H], outil: 'SAM 3' });
const type = mot => d(mot, .9, rect(0, 0, W, H))[0].type;
const photo = { width: W, height: H, data: new Uint8Array(W * H * 3).fill(128) };
const trouve = (els, t) => els.find(e => e.type === t);

const fenetre = rect(20, 20, 380, 200);
const dans = rect(100, 60, 160, 120);   // dans la fenêtre
const hors = rect(300, 230, 380, 290);  // hors de la fenêtre

test('lieu : ciel et sol extérieur donnent dehors, poids dedans nul', () => {
  const dets = [...d('sky', .9, rect(0, 0, W, 100)), ...d('ceiling', .6, rect(0, 0, W, 100)), ...d('ground', .8, rect(0, 200, W, H))];
  const r = lireLieu(dets, W, H);
  assert.equal(r.lieu, 'dehors');
  assert.equal(r.poids.dedans, 0);
});

test('lieu : maison couvrant 90 % sans plafond ni sol contraire donne dedans, confiance 1', () => {
  const dets = [...d('house', .9, rect(0, 0, W, 270)), ...d('ceiling', .8, rect(0, 0, W, 60)), ...d('floor', .8, rect(0, 240, W, H))];
  const r = lireLieu(dets, W, H);
  assert.equal(r.lieu, 'dedans');
  assert.equal(r.confiance, 1);
});

test('dedans : un lac vu par la fenêtre est gardé avec vu_par_vitre, un lac hors fenêtre est absent', () => {
  const fen = d('window', .9, fenetre);
  const garde = trouve(inventorier([...fen, ...d('lake', .9, dans)], photo, { lieu: 'dedans' }).elements, type('lake'));
  assert.ok(garde, 'lac vu par la fenêtre absent');
  assert.equal(garde.vu_par_vitre, true);
  const absent = inventorier([...fen, ...d('lake', .9, hors)], photo, { lieu: 'dedans' }).elements;
  assert.equal(trouve(absent, type('lake')), undefined);
});

test('dehors : un canapé vu à travers une fenêtre est gardé avec vu_par_vitre, un canapé hors fenêtre est absent', () => {
  const fen = d('window', .9, fenetre);
  const garde = trouve(inventorier([...fen, ...d('sofa', .9, dans)], photo, { lieu: 'dehors' }).elements, type('sofa'));
  assert.ok(garde, 'canapé vu par la fenêtre absent');
  assert.equal(garde.vu_par_vitre, true);
  const absent = inventorier([...fen, ...d('sofa', .9, hors)], photo, { lieu: 'dehors' }).elements;
  assert.equal(trouve(absent, type('sofa')), undefined);
});

test('dedans : un sapin décoré devant une fenêtre est gardé, sans vu_par_vitre', () => {
  const fen = d('window', .9, fenetre);
  const e = trouve(inventorier([...fen, ...d('christmas tree', .9, rect(150, 60, 200, 150))], photo, { lieu: 'dedans' }).elements, type('christmas tree'));
  assert.ok(e, 'sapin absent');
  assert.equal('vu_par_vitre' in e, false);
});

test('sans lieu : un lac hors fenêtre est gardé', () => {
  const fen = d('window', .9, fenetre);
  const e = trouve(inventorier([...fen, ...d('lake', .9, hors)], photo).elements, type('lake'));
  assert.ok(e, 'lac hors fenêtre absent sans lieu');
});

test('un sapin de la forme de la maison est écarté, un vrai sapin reste', () => {
  const dets = [...d('house', .9, rect(100, 100, 300, 250)), ...d('christmas tree', .8, rect(105, 100, 300, 245)), ...d('christmas tree', .8, rect(320, 150, 360, 250))];
  const inv = inventorier(dets, photo, { lieu: 'dehors' });
  assert.deepEqual(inv.elements.map(e => e.type).sort(), ['maison', 'sapin décoré']);
});
