import test from 'node:test';
import assert from 'node:assert/strict';

test('les poteaux d’un garde-corps en verre sont ceux de la photo, sinon réguliers', async () => {
  const { abscisses } = await import('../modele/lineaires.mjs'); assert.deepEqual(abscisses(0, 3, [2.2, .7, .75, 2.95]), [0, .7, 2.2, 3]); assert.deepEqual(abscisses(0, 1.5, []), [0, .75, 1.5]);
});

test('une rampe vue à travers un garde-corps en verre se place derrière lui, parallèle', async () => {
  const { derriereVerre } = await import('../modele/lineaires.mjs'), e = { id: 'b', type: 'garde-corps', boite: [200, 110, 260, 160] }, g = { id: 'a', type: 'garde-corps', variante: 'verre', boite: [100, 100, 400, 170] }, ctx = { inventaire: { elements: [g, e] }, faits: new Map([['a', { plan: { axe: 2, valeur: -5 } }]]) }, P = z => Array.from({ length: 5 }, () => [1, 2, z]);
  assert.deepEqual(derriereVerre(e, P(-7), ctx), { axe: 2, valeur: -7 }); assert.equal(derriereVerre(e, P(-4), ctx), null); assert.equal(derriereVerre({ ...e, boite: [600, 110, 660, 160] }, P(-7), ctx), null);
});

test('un mur vu au-dessus d’un garde-corps descend derrière lui jusqu’au plancher', async () => {
  const { piedDeMur } = await import('../modele/lineaires.mjs'), mur = { axe: 2, valeur: -8, vert: [3, 4] }, g = { boite: [500, 250, 850, 410], plan: { axe: 2, valeur: -5 }, ligne: { points: [[0, 2, -5], [1, 2, -5]] } };
  assert.equal(piedDeMur(mur, [600, 190, 750, 380], [g]), 2); assert.equal(piedDeMur({ ...mur, valeur: -4 }, [600, 190, 750, 380], [g]), null); assert.equal(piedDeMur(mur, [600, 190, 750, 600], [g]), null); assert.equal(piedDeMur(mur, [0, 190, 200, 380], [g]), null);
});
test('guirlande droite presque sans creux, flamme à sa taille dans la vasque, garde-corps en verre complet', async () => {
  const { accroches, foyerDans, gardeVitre } = await import('../sortie/scene.mjs'); assert.ok(accroches([[0, 1, 0], [.9, .995, 0], [1.8, 1, 0]]).sag <= .02); assert.ok(accroches([[0, 1, 0], [.9, .92, 0], [1.8, 1, 0]]).sag >= .1);
  const f = foyerDans({ size: 1, hauteur: 1 }, { l: .4, h: .5 }, 1); assert.ok(f.size > .6 && f.size < .65 && Math.abs(f.y + .68 * f.size - .68) < 1e-3); assert.equal(foyerDans({ size: 1, hauteur: 1 }, { l: 1, h: 1 }, 1), null); assert.equal(foyerDans({ size: 1, hauteur: 1 }, undefined, 1), null);
  const p = gardeVitre([[-1, 0, 0], [0, 0, 0], [1, 0, 0]], 1, { lisse: [90, 60, 40], montant: [20, 20, 20], neige: true }); assert.equal(p.length, 4); assert.ok(p[2].opacite < .2); const y = p.flatMap(q => q.triangles.flat().map(v => v[1])); assert.ok(Math.min(...y) >= 0 && Math.max(...y) < 1.1);
});

test('un objet posé sur un escalier tient sur la marche où tombe son regard', async () => {
  const { surMarche } = await import('../modele/lineaires.mjs'), l = { points: [[0, 0, -4], [0, 1, -6]], marches: 4 }, oeil = 2, vers = (y, z) => h => [0, h, z * (oeil - h) / (oeil - y)];
  assert.deepEqual(surMarche(l, vers(.5, -4.75)).map(v => Math.round(v * 100) / 100), [0, .5, -4.75]); assert.equal(surMarche(l, vers(0, -1)), null);
});
test('des ampoules isolées dans l’alignement prolongent le fil, une lampe à côté non', async () => {
  const { prolonger } = await import('../modele/fil.mjs'), fil = [[100, 50], [120, 50], [140, 50]], r = prolonger(fil, [[80, 51], [55, 49], [60, 120], [300, 50]], 10); assert.deepEqual([Math.min(...r.map(p => p[0])), Math.max(...r.map(p => p[0])), r.length], [55, 140, 5]);
});

test('une main courante suit la pente, avec un poteau à chaque bout et des barreaux réguliers', async () => {
  const { mainCourante } = await import('../modele/lineaires.mjs'), r = mainCourante([0, 0, 0], [0, .5, -1], .9, { tige: .05, espacement: .1 }), y = l => l.flat().map(p => p[1]);
  assert.ok(Math.abs(Math.max(...y(r.poteaux)) - 1.4) < .03 && Math.abs(Math.min(...y(r.poteaux))) < .03); assert.ok(Math.min(...y(r.lisse)) > .05); assert.ok(r.barreaux.length > 0 && r.barreaux.length % 9 === 0);
});

test('la largeur d’un escalier vu de côté se lit au pied de ses marches', async () => {
  const { piedDeCote } = await import('../modele/lineaires.mjs'), z = piedDeCote([[180, 590], [183, 690], [160, 711], [148, 711], [129, 702], [126, 640]], -1, ([, v]) => -1000 / (v - 650)); assert.deepEqual(z.map(v => Math.round(v * 10) / 10), [-19.2, -16.4]);
});
