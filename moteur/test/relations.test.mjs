import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inventorier, lireLieu, lireLigne } from '../inventaire/fusion.mjs';
import { VOCABULAIRE } from '../inventaire/vocabulaire.mjs';
import { crediter } from '../mesures/credit.mjs';

const W = 400, H = 300;
function rect(x0, y0, x1, y1) {
  const plages = [];
  for (let y = y0; y < y1; y++) plages.push(y * W + x0, x1 - x0);
  return { w: W, h: H, plages };
}
function ligne(mot, score, ...rects) {
  return { mot, vue: [0, 0, W, H], elements: rects.map(r => ({ score, boite: null, plages: r.plages })) };
}
const lire = (...lignes) => lignes.flatMap(l => lireLigne(l, { taille: [W, H], outil: 'SAM 3' }));
const photo = { width: W, height: H, data: new Uint8Array(W * H * 3).fill(128) };
const parType = (els, type) => els.find(e => e.type === type);

// Table posée sur un tapis, tasse posée sur la table.
const scenePosee = () => [
  ligne('rug', .9, rect(50, 200, 350, 290)),
  ligne('coffee table', .9, rect(100, 130, 300, 200)),
  ligne('cup', .9, rect(180, 100, 200, 130)),
];

test('pose_sur : la tasse repose sur la table, la table sur le tapis', () => {
  const { elements } = inventorier(lire(...scenePosee()), photo);
  const tasse = parType(elements, 'tasse'), table = parType(elements, 'table basse'), tapis = parType(elements, 'tapis');
  assert.equal(tasse.pose_sur, table.id);
  assert.equal(table.pose_sur, tapis.id);
});

test('arbre dont le bas touche un toit : pas de pose_sur, masque_par le toit', () => {
  const { elements } = inventorier(lire(ligne('pine tree', .9, rect(150, 120, 190, 200)), ligne('roof', .9, rect(50, 200, 350, 260))), photo);
  const sapin = parType(elements, 'conifère'), toit = parType(elements, 'toit');
  assert.equal(sapin.pose_sur, undefined);
  assert.equal(sapin.masque_par, toit.id);
});

test('bande de 10 % sans masque : couverture proche de .9 et zone inexpliquée', () => {
  const inv = inventorier(lire(ligne('sky', .9, rect(0, 0, 400, 270))), photo);
  assert.ok(Math.abs(inv.couverture - .9) < .02, `couverture ${inv.couverture}`);
  const zone = inv.inexplique.find(z => Math.abs(z.boite[1] - 900) <= 2);
  assert.ok(zone, 'zone absente');
  const attendu = [0, 900, 1000, 1000];
  zone.boite.forEach((v, i) => assert.ok(Math.abs(v - attendu[i]) <= 2, `boite ${zone.boite}`));
});

test('ordre inverse des détections : mêmes id et mêmes boîtes, id uniques', () => {
  const lignes = scenePosee();
  const a = inventorier(lire(...lignes), photo).elements;
  const b = inventorier(lire(...lignes.reverse()), photo).elements;
  assert.deepEqual(b, a);
  assert.equal(new Set(a.map(e => e.id)).size, a.length);
});

test('lieu : plafond et sol en bas et grand ciel au milieu donnent dedans, ciel en haut et sol extérieur donnent dehors', () => {
  const dedans = lire(ligne('ceiling', .9, rect(0, 0, 400, 60)), ligne('floor', .9, rect(0, 240, 400, 300)), ligne('sky', .9, rect(0, 80, 400, 220)));
  assert.equal(lireLieu(dedans, W, H).lieu, 'dedans');
  const dehors = lire(ligne('sky', .9, rect(0, 0, 400, 100)), ligne('ground', .9, rect(0, 200, 400, 300)));
  assert.equal(lireLieu(dehors, W, H).lieu, 'dehors');
});

test('vocabulaire : mots uniques, ou valide, seuil entre 0 et 1', () => {
  assert.equal(new Set(VOCABULAIRE.map(v => v.mot)).size, VOCABULAIRE.length);
  for (const v of VOCABULAIRE) {
    assert.ok(['tous', 'dedans', 'dehors'].includes(v.ou), `ou de ${v.mot}`);
    assert.ok(v.seuil > 0 && v.seuil < 1, `seuil de ${v.mot}`);
  }
});

test('crediter : bâti 1, toit 2, sans valeur 3, inconnu 0', () => {
  const seg = { a: [50, 100], b: [350, 100], longueur: 300 };
  const carteDe = v => ({ carte: new Uint8Array(W * H).fill(v), w: W, h: H });
  const [s1] = crediter([seg], carteDe(1));
  assert.equal(s1.credit, 1);
  const [s2] = crediter([seg], carteDe(2));
  assert.equal(s2.credit, 1);
  assert.equal(s2.toit, true);
  const [s3] = crediter([seg], carteDe(3));
  assert.equal(s3.credit, 0);
  const [s0] = crediter([seg], carteDe(0));
  assert.equal(s0.credit, .3);
});
