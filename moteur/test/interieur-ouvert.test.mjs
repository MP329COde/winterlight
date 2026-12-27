import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interieurOuvert, inventorier } from '../inventaire/fusion.mjs';
import { charpenteOuverte, murDevant } from '../modele/charpente.mjs';
import { compresser } from '../inventaire/masques.mjs';
import { parType } from '../inventaire/vocabulaire.mjs';

const W = 100, H = 60;
const masque = (x0, y0, x1, y1) => { const b = new Uint8Array(W * H); for (let y = y0; y < y1; y++) b.fill(1, y * W + x0, y * W + x1); return compresser(b, W, H); };
const det = (type, boite, score = .9) => ({ type, voc: parType(type), score, masque: masque(...boite), aire: (boite[2] - boite[0]) * (boite[3] - boite[1]), outil: 'test' });
const photo = { width: W, height: H, data: new Uint8Array(W * H * 4).fill(128) };

test('un canapé net hors des vitres ouvre l’intérieur : meubles et poutres gardés', () => {
  const d = [det('canapé', [10, 30, 30, 45]), det('poutre', [0, 5, 40, 9]), det('poutre', [50, 5, 90, 9]), det('bibliothèque', [0, 25, 8, 45])];
  assert.equal(interieurOuvert(d, photo), true);
  const types = inventorier(d, photo, { lieu: 'dehors' }).elements.map(e => e.type).sort();
  assert.deepEqual(types, ['bibliothèque', 'canapé', 'poutre', 'poutre']);
});

test('sans canapé sûr, ou vu par une vitre, le dehors reste le dehors', () => {
  assert.equal(interieurOuvert([det('canapé', [10, 30, 30, 45], .7), det('poutre', [0, 5, 40, 9]), det('poutre', [50, 5, 90, 9])], photo), false);
  assert.equal(interieurOuvert([det('canapé', [10, 30, 30, 45])], photo), false); // un salon de jardin
  const vitre = [det('fenêtre', [5, 20, 40, 50]), det('canapé', [10, 30, 30, 45]), det('poutre', [50, 5, 90, 9]), det('poutre', [50, 12, 90, 16])];
  assert.equal(interieurOuvert(vitre, photo), false);
  assert.ok(!inventorier(vitre, photo, { lieu: 'dehors' }).elements.some(e => e.type === 'poutre'));
});

// Caméra droite : le pixel (u, v) regarde vers -z.
const vue = { rayon: (u, v) => [(u - W / 2) / 100, (H / 2 - v) / 100, -1] };

test('charpente ouverte : la barre suit la silhouette et reste devant le mur', () => {
  const inventaire = { elements: [{ id: 'poutre-1', type: 'poutre', couleur: '#805030' }], masques: { 'poutre-1': masque(10, 10, 90, 14) } };
  const points = []; for (let u = 10; u < 90; u += 4) { const r = vue.rayon(u, 12); points.push([r[0] * 3, 1 + r[1] * 3, r[2] * 3]); }
  const nuage = { vue, points: () => points };
  const [p] = charpenteOuverte({ inventaire, nuage, metre: .6 });
  assert.ok(Math.abs(p.bouts[0][2] + 3) < .3 && Math.abs(p.bouts[1][0] - p.bouts[0][0]) > 2);
  const mur = { axe: 2, valeur: -2, contour: [[-5, -1], [5, -1], [5, 4], [-5, 4]] };
  assert.ok(murDevant(vue.rayon(50, 30), vue, [50, 30], [mur]) < 2.1);
  const [q] = charpenteOuverte({ inventaire, nuage, panneaux: [mur], metre: .6 });
  assert.ok(q.bouts[0][2] > -2 && q.bouts[1][2] > -2);
});
