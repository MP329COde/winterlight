import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inventorier, lireLigne } from '../inventaire/fusion.mjs';

const W = 400, H = 300, OUTIL = 'SAM 3';
const cfg = { taille: [W, H], outil: OUTIL };

// Encode un tableau de bits en plages [début, longueur, ...].
function encoder(bits) {
  const plages = [];
  for (let i = 0; i < bits.length;) {
    if (bits[i]) { let j = i; while (j < bits.length && bits[j]) j++; plages.push(i, j - i); i = j; } else i++;
  }
  return { w: W, h: H, plages };
}
function rect(x0, y0, x1, y1) {
  const bits = new Uint8Array(W * H);
  for (let y = y0; y < y1; y++) bits.fill(1, y * W + x0, y * W + x1);
  return encoder(bits);
}
// Une ligne = un mot, un score, un élément dont le masque réunit les rectangles donnés.
function ligne(mot, score, ...rects) {
  const bits = new Uint8Array(W * H);
  for (const r of rects) for (let k = 0; k < r.plages.length; k += 2) bits.fill(1, r.plages[k], r.plages[k] + r.plages[k + 1]);
  return { mot, vue: [0, 0, W, H], elements: [{ score, plages: encoder(bits).plages }] };
}
const lire = (...lignes) => lignes.flatMap(l => lireLigne(l, cfg));
const photo = { width: W, height: H, data: new Uint8Array(W * H * 3).fill(128) };

test('lireLigne : mot inconnu, score sous le seuil, remise à l\'échelle', () => {
  assert.deepEqual(lireLigne(ligne('mot inconnu', .9, rect(0, 0, 50, 50)), cfg), []);
  assert.deepEqual(lire(ligne('sofa', .3, rect(0, 0, 50, 50))), []);
  const r = lireLigne(ligne('sofa', .4, rect(0, 0, 50, 50)), { taille: [W, H], outil: 'Grounding DINO + SAM 2.1' });
  assert.equal(r.length, 1);
  assert.ok(r[0].score > .5, `score ${r[0].score}`);
});

test('même canapé vu deux fois à 5 px : un seul élément', () => {
  const { elements } = inventorier(lire(ligne('sofa', .9, rect(100, 100, 300, 200)), ligne('sofa', .85, rect(105, 100, 305, 200))), photo);
  assert.equal(elements.length, 1);
});

test('masque couvrant 3 coussins : 3 éléments, quelle que soit sa note', () => {
  for (const score of [.95, .6]) {
    const c = [rect(50, 50, 100, 100), rect(150, 50, 200, 100), rect(250, 50, 300, 100)];
    const dets = lire(ligne('throw pillow', .9, c[0]), ligne('throw pillow', .8, c[1]), ligne('throw pillow', .7, c[2]),
      ligne('throw pillow', score, ...c));
    assert.equal(inventorier(dets, photo).elements.length, 3, `masque noté ${score}`);
  }
});

test('fenêtre contenant 2 vitres couvrant 80 % : 3 éléments, vitres rattachées', () => {
  const dets = lire(ligne('window', .9, rect(100, 50, 300, 250)), ligne('window', .8, rect(100, 50, 200, 250)),
    ligne('window', .8, rect(200, 50, 300, 170)));
  const { elements } = inventorier(dets, photo);
  assert.equal(elements.length, 3);
  const grande = elements.reduce((a, b) => (b.aire > a.aire ? b : a));
  assert.equal(elements.filter(e => e.parent === grande.id).length, 2);
});

test('armchair .9 et chair .6 au même endroit : un élément fauteuil, chaise en autre', () => {
  const dets = lire(ligne('armchair', .9, rect(100, 100, 200, 200)), ligne('chair', .6, rect(100, 100, 200, 200)));
  const { elements } = inventorier(dets, photo);
  assert.equal(elements.length, 1);
  assert.equal(elements[0].type, 'fauteuil');
  assert.equal(elements[0].autres[0].type, 'chaise');
});

test('ciel en deux morceaux : un seul élément', () => {
  const { elements } = inventorier(lire(ligne('sky', .9, rect(0, 0, 400, 40)), ligne('sky', .85, rect(0, 50, 400, 90))), photo);
  assert.equal(elements.length, 1);
});

test('une rangée de « spots » le long d’une guirlande lumineuse : ce sont ses ampoules', () => {
  const g = ligne('string lights', .8, rect(50, 100, 350, 106)), spot = x => ligne('recessed ceiling light', .8, rect(x, 108, x + 8, 116)), loin = ligne('recessed ceiling light', .8, rect(200, 20, 208, 28));
  const types = l => inventorier(lire(...l), photo).elements.map(e => e.type).sort();
  assert.deepEqual(types([g, spot(80), spot(140), spot(200), spot(260), loin]), ['guirlande lumineuse', 'spot']);
  assert.deepEqual(types([g, spot(80), loin]), ['guirlande lumineuse', 'spot', 'spot']);
});

test('une « plante en pot » conique et illuminée est un petit sapin', () => {
  const cone = { ...ligne('potted plant', .9, ...Array.from({ length: 80 }, (_, i) => rect(200 - Math.ceil(i / 4) - 1, 100 + i, 200 + Math.ceil(i / 4) + 1, 101 + i))) };
  const nuit = lampes => { const data = new Uint8Array(W * H * 3).fill(60); for (let y = 100; y < 180; y += 4) for (let x = 180; x < 220; x += lampes) data.set([240, 190, 90], 3 * (y * W + x)); return { width: W, height: H, data }; };
  assert.equal(inventorier(lire(cone), nuit(4)).elements[0].type, 'sapin décoré'); assert.equal(inventorier(lire(cone), { ...photo }).elements[0].type, 'plante en pot');
  assert.equal(inventorier(lire(ligne('potted plant', .9, rect(180, 100, 220, 180))), nuit(4)).elements[0].type, 'plante en pot');
});

test('deux plafonds séparés par une poutre : aucun pixel compté deux fois', async () => {
  const { plafondsSepares } = await import('../inventaire/fusion.mjs'), { aire, commun, compresser } = await import('../inventaire/masques.mjs'), bande = (a, b) => { const m = new Uint8Array(400); for (let i = 0; i < 400; i++) if (i % 20 >= a && i % 20 < b) m[i] = 1; return compresser(m, 20, 20); };
  const grand = { type: 'plafond', masque: bande(0, 16) }, petit = { type: 'plafond', masque: bande(11, 16) }, mur = { type: 'mur', masque: bande(0, 5) }; plafondsSepares([petit, mur, grand]); assert.equal(commun(grand.masque, petit.masque), 0); assert.equal(aire(grand.masque), 220); assert.equal(aire(petit.masque), 100); assert.equal(aire(mur.masque), 100);
});

test('la couronne au milieu d’une porte n’est pas une vitre latérale', () => {
  const porte = ligne('door', .85, rect(150, 50, 200, 110), rect(150, 140, 200, 250), rect(150, 110, 160, 140), rect(190, 110, 200, 140)), { elements } = inventorier(lire(porte, ligne('glass door', .51, rect(146, 48, 204, 252))), photo); assert.equal(elements.filter(e => e.type === 'fenêtre').length, 0, JSON.stringify(elements.map(e => [e.type, e.boite])));
});

test('deux noms pour un même contour ne font qu’un élément, sous le nom le plus sûr', async () => {
  const { synonymes } = await import('../inventaire/fusion.mjs'), M = (a, n) => ({ w: 100, h: 10, plages: [a, n] }), l = [{ type: 'poteau', score: .87, masque: M(100, 50) }, { type: 'souche', score: .95, masque: M(101, 48) }, { type: 'terrasse', score: .8, masque: M(300, 50) }, { type: 'porche', score: .5, masque: M(330, 50) }, { type: 'neige au sol', score: .4, masque: M(300, 50) }];
  const [poteau, souche] = l; assert.deepEqual(synonymes(l), [poteau]); assert.equal(souche.masque, poteau.masque);
});

test('une porte contenue dans un meuble est un battant, pas une porte de la pièce', async () => {
  const { battants } = await import('../inventaire/fusion.mjs'), M = (a, n) => ({ w: 100, h: 10, plages: [a, n] }), meuble = { type: 'meuble de cuisine', masque: M(100, 60) }, p1 = { type: 'porte', masque: M(100, 29) }, p2 = { type: 'porte', masque: M(130, 30) }, vraie = { type: 'porte', masque: M(300, 60) };
  assert.deepEqual(battants([meuble, p1, vraie, p2]), [p1, p2]); assert.equal(meuble.battants, 2);
});

test('un plancher ne contient pas l’escalier qui y mène', async () => {
  const { sansEscalier } = await import('../inventaire/fusion.mjs'), { aire } = await import('../inventaire/masques.mjs'), M = (a, n) => ({ w: 100, h: 10, plages: [a, n] }), l = [{ type: 'porche', masque: M(100, 90) }, { type: 'escalier', masque: M(150, 30) }]; sansEscalier(l); assert.equal(aire(l[0].masque), 60);
});

test('vu d’une pièce, un poteau au pied dans la neige est dehors, un montant de baie non', async () => {
  const { poteauxDehors } = await import('../inventaire/fusion.mjs'), { compresser } = await import('../inventaire/masques.mjs'), M = (x0, x1, y0, y1) => { const b = new Uint8Array(40000); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) b[y * 200 + x] = 1; return compresser(b, 200, 200); };
  const dehors = { type: 'poteau', masque: M(50, 54, 40, 120) }, montant = { type: 'poteau', masque: M(100, 104, 40, 160) }; poteauxDehors([dehors, montant, { type: 'neige au sol', masque: M(20, 150, 100, 150) }]); assert.equal(dehors.travers, true); assert.equal(montant.travers, undefined);
});

test('un poteau au bout d’un tas de bûches est son arceau, un vrai poteau reste un poteau', async () => {
  const { arceaux } = await import('../inventaire/fusion.mjs'), { compresser } = await import('../inventaire/masques.mjs'), M = (x0, x1, y0, y1) => { const b = new Uint8Array(40000); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) b[y * 200 + x] = 1; return compresser(b, 200, 200); };
  const tas = { type: 'bûches', masque: M(50, 120, 100, 150) }, arc = { type: 'poteau', variante: 'métal', masque: M(48, 60, 98, 148) }, haut = { type: 'poteau', masque: M(48, 60, 20, 148) }, loin = { type: 'poteau', masque: M(170, 180, 100, 150) }; arceaux([tas, arc, haut, loin]); assert.deepEqual([arc.type, haut.type, loin.type], ['porte-bûches', 'poteau', 'poteau']); assert.equal(arc.variante, undefined); assert.equal(arc.voc.famille, 'objet');
});
test('un sapin illuminé garde son nom même quand « conifère » gagne d’un point, un sapin de forêt reste un conifère', async () => {
  const { illumine } = await import('../inventaire/fusion.mjs'), e = (score, ...autres) => ({ score, autres: autres.map(([type, confiance]) => ({ type, confiance })) });
  assert.equal(illumine(e(.9, ['sapin décoré', .89], ['guirlande lumineuse', .6])), true); assert.equal(illumine(e(.9, ['sapin décoré', .76])), false); assert.equal(illumine(e(.8, ['feuillu', .7])), false);
});
