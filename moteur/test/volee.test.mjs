import test from 'node:test';
import assert from 'node:assert/strict';
import { voleeOuverte } from '../modele/volee.mjs';
import { prolongerSol } from '../modele/interieur.mjs';
import { nuances } from '../sortie/lumiere.mjs';

test('un escalier d’intérieur est ouvert : ses marches montent et rien ne remplit dessous', () => {
  const v = voleeOuverte([[0, 0, 0], [0, 3, -4]], 1, 15), y = v.marches.flat().map(p => p[1]); assert.equal(v.marches.length, 15 * 12); assert.ok(Math.abs(Math.max(...y) - 3) < 1e-9);
  const loin = v.marches.flat().filter(p => p[2] < -3.5).map(p => p[1]); assert.ok(Math.min(...loin) > 2.4); assert.ok(v.limons.flat().filter(p => p[2] < -3.9).every(p => p[1] > 2.4));
});
test('un parquet coupé par l’image continue hors champ, son bord visible ne bouge pas', () => {
  const e = { contour: [[600, 800], [1000, 800], [1000, 1000], [600, 1000]] }, q = [[0, 4], [2, 4], [2, 2], [0, 2]], r = prolongerSol(q, e, { elements: [] }, [[-5, 3], [-1, 9]]);
  const x = r.map(p => p[0]), y = r.map(p => p[1]); assert.ok(Math.abs(Math.min(...x)) < .01 && Math.max(...x) === 3); assert.ok(Math.abs(Math.max(...y) - 4) < .01 && Math.min(...y) < 1);
});
test('les deux matières d’un escalier se lisent sur la photo', () => {
  const photo = { width: 100, height: 1, data: Uint8Array.from({ length: 300 }, (_, i) => i < 90 ? 20 : 180) }, n = nuances(photo, { w: 100, h: 1, plages: [0, 100] }); assert.ok(Math.max(...n.sombre) < 30 && Math.min(...n.clair) > 170);
});

test('la poutre sous les marches n’est pas un garde-corps : c’est le limon de l’escalier', async () => {
  const { limonDe } = await import('../modele/lineaires.mjs'), bande = (dy, x0 = 100, x1 = 200) => Array.from({ length: 11 }, (_, i) => x0 + (x1 - x0) * i / 10).flatMap(x => [[x, x + dy], [x, x + dy + 20]]);
  const boite = c => [Math.min(...c.map(p => p[0])), Math.min(...c.map(p => p[1])), Math.max(...c.map(p => p[0])), Math.max(...c.map(p => p[1]))], el = (id, c) => ({ id, type: 'garde-corps', contour: c, boite: boite(c) }), esc = { id: 'e', type: 'escalier', boite: [95, 95, 205, 270] };
  const haut = el('rampe', bande(0)), bas = el('limon', bande(45)); assert.equal(limonDe(esc, [haut, bas])?.id, 'limon'); assert.equal(limonDe(esc, [haut]), null); assert.equal(limonDe(esc, [haut, el('loin', bande(45, 400, 500))]), null);
  const v = voleeOuverte([[0, 0, 0], [0, 3, -4]], 1, 15, { central: true }); assert.ok(v.limons.flat().every(p => Math.abs(p[0]) < .1)); // au tiers de sa longueur, il a déjà toute son épaisseur
  const pied = v.limons.flat().filter(p => p[1] === 0).map(p => -p[2]); assert.ok(Math.max(...pied) > .2 && Math.max(...pied) < .6);
  // Faces tournées vers l'extérieur : sinon on voit à travers le limon.
  for (const w of [v, voleeOuverte([[0, 0, 0], [0, 3, -4]], 1, 15)]) for (const l of [w.limons.slice(0, 12), w.marches.slice(0, 12)]) assert.ok(l.reduce((s, [a, b, c]) => s + a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]), 0) > 0);
});

test('un garde-corps coupé en deux par un sapin garde toute sa longueur', async () => {
  const { etendueEntiere } = await import('../modele/lineaires.mjs'), w = 500, plages = []; for (let y = 100; y < 130; y++) plages.push(y * w + 50, 200, y * w + 300, 80);
  const e = { boite: [100, 200, 760, 260], contour: [[100, 200], [500, 200], [500, 260], [100, 260]] }, r = etendueEntiere(e, { w, h: 500, plages }, w, 500), u = r.contour.map(p => p[0]); assert.ok(Math.min(...u) <= 104 && Math.max(...u) >= 750); const plein = { ...e, contour: [[100, 200], [760, 200], [760, 260]] }; assert.equal(etendueEntiere(plein, { w, h: 500, plages }, w, 500), plein);
});

test('un escalier à limon central : sa largeur se lit des deux côtés, et il ne passe pas derrière le mur', async () => {
  const { autourDuLimon, rampeIntegree } = await import('../modele/lineaires.mjs'), { viseur } = await import('../modele/nuage.mjs'), { compresser } = await import('../inventaire/masques.mjs'), W = 800, H = 600, vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, W, H);
  // Vrai escalier : axe à x = -3, large de 1, du sol (z = -10) à y = 2 (z = -6) ; mur à x = -3,5.
  const E = new Uint8Array(W * H), L = new Uint8Array(W * H); for (let i = 0; i <= 4000; i++) { const t = i / 4000, y = 2 * t, z = -10 + 4 * t, u = x => Math.round(vue.pixel([x, y - 1, z])[0]), v = Math.round(vue.pixel([-3, y - 1, z])[1]); for (let x = u(-3.5); x < u(-2.5); x++) E[v * W + x] = 1; for (let x = u(-3.05); x < u(-2.95); x++) L[v * W + x] = 1; }
  const m = { escalier: compresser(E, W, H), limon: compresser(L, W, H) }, r = autourDuLimon(m, vue, -4, -3.5, W, H); assert.ok(Math.abs(r.valeur + 3) < .06, `axe ${r.valeur}`); assert.ok(Math.abs(r.largeur - 1) < .06, `largeur ${r.largeur}`);
  // Le plafond, vu de dessous, cache tout ce qui dépasse y = 1,7.
  const { hauteurOuFinit } = await import('../modele/lineaires.mjs'), coupe = Math.round(vue.pixel([-3, .7, -10 + 4 * .85])[1]), P1 = new Uint8Array(W * H), E1 = E.slice(); for (let i = 0; i < coupe * W; i++) { P1[i] = 1; E1[i] = 0; } const y = hauteurOuFinit(compresser(E1, W, H), compresser(P1, W, H), r.profil, vue, W, H); assert.ok(Math.abs(y - 1.7) < .06, `plafond ${y}`); assert.equal(hauteurOuFinit(compresser(E1, W, H), compresser(new Uint8Array(W * H).fill(1, 0, 5 * W), W, H), r.profil, vue, W, H), null);
  const pres = autourDuLimon(m, vue, -2, -3.5, W, H); assert.equal(pres.valeur, -2); assert.equal(autourDuLimon(m, vue, 2, 3.5, W, H), null);
  const cotes = [-3.5, -2.5].map(x => ({ axe: 0, bas: [x, 0, -10], haut: [x, 2, -6] })), P = (x, y, z) => { const q = vue.pixel([x, y - 1, z]); return [q[0] / W * 1000, q[1] / H * 1000]; }, contour = [P(-2.5, 0, -10), P(-2.5, .45, -10), P(-2.5, 1.95, -7), P(-2.5, 2.45, -6), P(-2.5, 2, -6)];
  const g = rampeIntegree({ contour, boite: [Math.min(...contour.map(p => p[0])), 0, Math.max(...contour.map(p => p[0])), 0], couleur: '#403020' }, { cotes, marches: 10 }, { nuage: { vue }, W, H }); assert.equal(g.points[0][0], -2.5); assert.ok(Math.abs(g.espacement - .2) < 1e-9); assert.ok(g.hauteur > .3 && g.hauteur < .6);
  const bas = rampeIntegree({ contour, boite: [0, 0, 1000, 0], couleur: '#403020' }, { cotes: [cotes[1]], marches: 10 }, { nuage: { vue }, W, H }, 1.7); assert.ok(Math.max(...bas.pieces[0].triangles.flat().map(p => p[1])) < 1.74);
});

test('la teinte des marches ignore le limon noir et le mur blanc vu entre elles', async () => {
  const { teinteMarches } = await import('../sortie/lumiere.mjs'), c = [[20, 20, 22], [235, 225, 210], [150, 95, 50]], photo = { width: 300, height: 1, data: Uint8Array.from({ length: 900 }, (_, i) => c[Math.floor(i / 300)][i % 3]) }, t = teinteMarches(photo, { w: 300, h: 1, plages: [0, 300] }, [{ plages: [0, 100] }]); assert.ok(Math.abs(t[0] - 150) < 5 && Math.abs(t[2] - 50) < 5);
});
