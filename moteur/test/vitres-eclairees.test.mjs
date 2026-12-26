// Une vitre éclairée vue de dehors n'est pas un aplat : carreaux d'intensités lues sur la photo, lampes et meubles en petits volumes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decoller, lireCarreaux, lireDedans } from '../modele/exterieur.mjs';
import { decouper, versScene, vitragePeint } from '../sortie/scene.mjs';

// Une vitre de 1,2 sur .7 (hauteurs de caméra) dans un plan z = -1, photographiée à 200 pixels par unité ; couleur(u, y) donne le RVB en chaque point.
const W = 240, H = 140, vue = { pixel: ([u, y]) => [u * 200, (.7 - (y + 1)) * 200] }, forme = { a: 0, b: 1.2, bas: 0, haut: .7, contour: [[0, 0], [1.2, 0], [1.2, .7], [0, .7]] };
const vitre = couleur => { const data = new Uint8Array(W * H * 3); for (let v = 0; v < H; v++) for (let x = 0; x < W; x++) data.set(couleur((x + .5) / 200, .7 - (v + .5) / 200), 3 * (v * W + x)); return { photo: { width: W, height: H, data }, forme, axe: 2, valeur: -1, vue, bits: new Uint8Array(W * H).fill(1), W, H }; };
const chaud = [180, 120, 70], sombre = [60, 35, 20], lampe = [255, 240, 200];

test('une vitre dont la lumière change est coupée en carreaux, chacun à sa clarté ; unie, elle reste entière', () => {
  const c = lireCarreaux(vitre(u => u < .6 ? chaud : sombre));
  assert.ok(c.length > 1); assert.ok(c[0].clarte > 3 * c.at(-1).clarte, `${c[0].clarte} ${c.at(-1).clarte}`);
  assert.equal(lireCarreaux(vitre(() => chaud)).length, 1);
});
test('les coupes tombent sur les barres vues, les autres barres restent dans les carreaux', () => {
  const c = lireCarreaux({ ...vitre(() => chaud), montants: [.3, .6, .9], traverses: [.35] });
  assert.equal(c.length, 2); assert.deepEqual(c.map(x => [x.u0, x.u1, x.cols, x.rows]), [[0, .6, 2, 2], [.6, 1.2, 2, 2]]);
});
test('une tache vive est une lampe, une masse sombre en bas un meuble, une barre mince ni l’une ni l’autre', () => {
  const r = lireDedans(vitre((u, y) => Math.hypot(u - .9, y - .5) < .04 ? lampe : u > .2 && u < .6 && y < .25 ? sombre : Math.abs(u - .75) < .012 ? sombre : chaud));
  assert.equal(r.lampes.length, 1); assert.ok(Math.abs(r.lampes[0].u - .9) < .03 && Math.abs(r.lampes[0].y - .5) < .03);
  assert.equal(r.meubles.length, 1); const q = r.meubles[0]; assert.ok(Math.abs(q.u0 - .2) < .08 && Math.abs(q.u1 - .6) < .08 && q.y1 < .32);
});
test('sous un toit en pente, un carreau suit la pente et ce qui la dépasse n’existe pas', () => {
  const q = [[0, 0], [2, 0], [2, .2], [0, 2.2]];
  assert.deepEqual(decouper(q, { u0: 0, u1: 1, y0: 0, y1: 2 }).map(p => p.map(v => Math.round(v * 100) / 100)), [[0, 0], [1, 0], [1, 1.2], [0, 2]]);
  assert.equal(decouper(q, { u0: 1, u1: 2, y0: 1.3, y1: 2 }), null);
  assert.ok(vitragePeint('f', .02).glow < vitragePeint('f', .2).glow); assert.ok(vitragePeint('f', 5).glow <= 3);
});
test('chaque carreau est un vitrage à part, avec son nom et son éclat', () => {
  const carreaux = [{ u0: -6, u1: -5.5, y0: .5, y1: 1.5, cols: 2, rows: 3, clarte: .05 }, { u0: -5.5, u1: -5, y0: .5, y1: 1.5, cols: 2, rows: 3, clarte: .25 }];
  const o = { id: 'f-1', type: 'fenêtre', baie: { axe: 2, valeur: -3, contour: [[-6, .5], [-5, .5], [-5, 1.5], [-6, 1.5]], carreaux, cadre: [20, 20, 22] }, pieces: [{ couleur: [30, 30, 30], triangles: [] }, { couleur: [220, 170, 90], triangles: [] }] };
  const l = versScene({ metre: 2, objets: [o] }, { id: 'baie', titre: 'Baie', camera: { champ: 45, inclinaison: 0, roulis: 0, cap: 0 }, lieu: 'dehors' }).scene.elements.filter(e => e.type === 'glazing');
  assert.equal(l.length, 2); assert.equal(new Set(l.map(e => e.id)).size, 2); assert.ok(l[0].params.glow < l[1].params.glow); assert.deepEqual([l[0].params.cols, l[0].params.rows], [2, 3]);
});
test('une petite vitre posée sur une grande passe devant elle', () => {
  const o = (contour) => ({ baie: { axe: 2, valeur: -4, contour } }), g = o([[0, 0], [2, 0], [2, 2], [0, 2]]), p = o([[.5, 0], [1, 0], [1, 1], [.5, 1]]), a = o([[3, 0], [4, 0], [4, 1], [3, 1]]);
  decoller([p, g, a]); assert.equal(g.baie.valeur, -4); assert.equal(a.baie.valeur, -4); assert.ok(p.baie.valeur > -4);
});
