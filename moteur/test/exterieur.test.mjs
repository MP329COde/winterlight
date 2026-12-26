import test from 'node:test';
import assert from 'node:assert/strict';
import { contourVu, pan, percerPlan } from '../modele/exterieur.mjs';
import { compresser } from '../inventaire/masques.mjs';
import { viseur } from '../modele/nuage.mjs';

test('un pan de toit incliné garde son dessus et descend de son épaisseur', () => {
  const haut = [[0, 3, -5], [0, 3, -9], [2, 2, -9], [2, 2, -5]], t = pan(haut, .1), pts = t.flat(); assert.ok(t.length >= 12);
  const n = [1 / Math.hypot(1, 2), 2 / Math.hypot(1, 2), 0], d = p => n[0] * p[0] + n[1] * (p[1] - 3); assert.ok(Math.abs(Math.max(...pts.map(d))) < 1e-6); assert.ok(Math.abs(Math.min(...pts.map(d)) + .1) < 1e-6);
  for (const c of haut) assert.ok(pts.some(p => Math.hypot(...p.map((v, k) => v - c[k])) < 1e-6));
});
test('le rayon d’un pixel rencontre un plan incliné sur ce plan', () => {
  const vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, 1000, 600), n = [0, .8, .6], o = [0, 2, -6], p = percerPlan(vue, [500, 250], n, o);
  assert.ok(p); assert.ok(Math.abs(n[1] * (p[1] - o[1]) + n[2] * (p[2] - o[2])) < 1e-6);
});

test('la terre ferme s’arrête à la rive et n’est pas trouée par ce qui la cache', async () => {
  const { terreFerme } = await import('../modele/dehors.mjs'), W = 100, H = 60, vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, W, H), terre = new Uint8Array(W * H), eau = new Uint8Array(W * H);
  for (let v = 32; v < H; v++) for (let u = 0; u < W; u++) if (v > 50) eau[v * W + u] = 1; else if (!(u > 40 && u < 60 && v < 45)) terre[v * W + u] = 1; // un objet cache le sol au milieu
  const l = terreFerme({ vue, eau, terre, W, H, max: 45 }), c = l[0], d = c.map(p => Math.hypot(...p)); assert.equal(l.length, 1); assert.ok(c.length > 20);
  const rive = 1 / ((50.5 - 30) / (30 / Math.tan(25 * Math.PI / 180))); assert.ok(Math.min(...d) > rive * .9, `${Math.min(...d)} contre ${rive}`); assert.ok(d.filter(v => v > 44).length > 20, 'le sol continue derrière l’objet');
  for (let v = 0; v < H; v++) for (let u = 40; u < 60; u++) { terre[v * W + u] = 0; eau[v * W + u] = v > 31 ? 1 : 0; } assert.equal(terreFerme({ vue, eau, terre, W, H, max: 45 }).length, 2, 'un bras d’eau sépare deux terres');
});

test('un garde-corps le long d’un escalier devient une rampe en pente, pas un garde-corps à plat', async () => {
  const { rampe } = await import('../modele/lineaires.mjs'), W = 1000, H = 600, vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, W, H);
  const cotes = [-1, 1].map(s => ({ axe: 0, bas: [s, .1, -5], haut: [s, .6, -6] })), px = p => vue.pixel([p[0], p[1] - 1, p[2]]).map((v, i) => v / (i ? H : W) * 1000), [g, d] = cotes.map(c => [px(c.bas), px(c.haut)]);
  const boite = [Math.min(g[0][0], g[1][0]), g[1][1], Math.max(d[0][0], d[1][0]), g[0][1]], escalier = { id: 'escalier-1', type: 'escalier', ligne: { cotes } }, ctx = { inventaire: { elements: [{ id: 'escalier-1', boite }] }, faits: new Map([['escalier-1', escalier]]), nuage: { vue }, W, metre: .6 };
  const bord = c => ({ id: 'gc', type: 'garde-corps', couleur: '#805030', boite: [Math.min(c[0][0], c[1][0]) - 5, c[1][1] - 100, Math.max(c[0][0], c[1][0]) + 5, c[0][1]] });
  const a = rampe(bord(g), ctx), b = rampe(bord(d), ctx); assert.equal(a.plan.valeur, -1); assert.equal(b.plan.valeur, 1); assert.ok(a.points.at(-1)[1] > a.points[0][1] + .4);
  assert.equal(rampe({ ...bord(d), boite: [boite[2] + 1, boite[1] - 100, boite[2] + 300, boite[1] + 2] }, ctx), null, 'un garde-corps de terrasse reste à plat');
});

test('un arbre coupé par le haut de l’image ou trop grand reprend une taille d’arbre', async () => {
  const { bornerArbre } = await import('../modele/dehors.mjs'), b = { x: 3, y: 0, z: -40, l: 8, h: 97, p: 8 };
  const a = bornerArbre(b, { coupe: true, visible: 18, usuelle: 9, max: 30 }); assert.ok(a.h < 21 && a.h > 18 && a.z === -40);
  const c = bornerArbre(b, { coupe: false, visible: 97, usuelle: 9, max: 30 }); assert.equal(c.h, 30); assert.ok(c.z > -13 && c.l < 3);
  assert.equal(bornerArbre({ ...b, h: 12 }, { coupe: false, visible: 12, usuelle: 9, max: 30 }).h, 12);
});

test('la neige est une surface continue : plate où l’on marche, sous la glace dans le lac, en pente sous une butte', async () => {
  const { hauteurNeige, nappe, distanceSignee } = await import('../modele/neige.mjs'), carre = [[-5, -4], [5, -4], [5, 5], [-5, 5]], butte = { contour: [[-2, 1], [2, 1], [2, 4], [-2, 4]], y: 1 };
  assert.equal(distanceSignee(carre, 0, 0), 4); assert.equal(distanceSignee(carre, 7, 0), -2);
  const h = hauteurNeige({ terres: [carre], eau: -.18, buttes: [butte], metre: .6 }); assert.ok(Math.abs(h(4, -2)) < .03, `${h(4, -2)}`); assert.ok(h(9, 0) < -.18); assert.ok(h(0, 2) > .99); assert.ok(h(0, .2) > .1 && h(0, .2) < .95);
  const { triangles, normales } = nappe({ hauteur: h }); assert.equal(triangles.length, normales.length); assert.ok(triangles.length < 60000);
  for (const l of normales) for (const n of l) assert.ok(n[1] > 0 && Math.abs(Math.hypot(...n) - 1) < 1e-6);
  const [a, b, c] = triangles[500], u = b.map((v, k) => v - a[k]), v = c.map((x, k) => x - a[k]); assert.ok(u[2] * v[0] - u[0] * v[2] > 0, 'faces vers le haut');
});

test('un petit objet manqué par l’ajustement se pose là où son pied touche le sol', async () => {
  const { poserParPied } = await import('../modele/construire.mjs'), W = 1000, H = 600, vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, W, H), px = p => vue.pixel([p[0], p[1] - 1, p[2]]), a = px([1, 0, -4]), b = px([1.4, 0, -4]), c = px([1.2, .3, -4]);
  const o = { vue, boite: [a[0], c[1] / H * 1000, b[0], a[1] / H * 1000], W, H, D: 5, attendu: { l: .5, h: .3, p: .4 } }, v = poserParPied(o); assert.ok(Math.abs(v.l - .4) < .02 && Math.abs(v.h - .3) < .05 && Math.abs(v.x - 1.2) < .1 && Math.abs(v.z + 4) < .3, JSON.stringify(v));
  assert.equal(poserParPied({ ...o, attendu: { l: 8, h: 6, p: 8 } }), null); assert.equal(poserParPied({ ...o, D: 40 }), null);
});

test('arbre lu par sa cime : bonne hauteur même quand un toit cache son pied', async () => {
  const { arbreDirect } = await import('../modele/dehors.mjs'), { compresser } = await import('../inventaire/masques.mjs'), W = 600, H = 400, vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, W, H), D = 30, h = 14, l = 6, bits = new Uint8Array(W * H);
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const r = vue.rayon(u + .5, v + .5), k = D / -r[2], x = r[0] * k, y = 1 + r[1] * k; if (y > 6 && y < h && Math.abs(x) < l / 2 * (h - y) / h) bits[v * W + u] = 1; } // le bas est caché jusqu'à 6 unités
  const a = arbreDirect({ vue, masque: compresser(bits, W, H), D, type: 'conifère' }); assert.ok(Math.abs(a.h - h) < .7, `h ${a.h}`); assert.ok(Math.abs(a.l - l) < 1.3, `l ${a.l}`); assert.ok(Math.abs(a.x) < .2 && a.y === 0);
});

test('plancher vu par la tranche : il ne déborde pas de son masque', async () => {
  const { entreRayons } = await import('../modele/exterieur.mjs'), W = 600, H = 400, vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, W, H), c = entreRayons([[-20, 5], [20, 5], [20, 15], [-20, 15]], vue, [400, 480, 600, 520], W, H);
  assert.ok(c.length >= 4); for (const [x, d] of c) { const [u] = vue.pixel([x, 0, -d]); assert.ok(u > .39 * W && u < .61 * W, `u ${u}`); }
  assert.equal(entreRayons([[-20, 5], [20, 5], [20, 15]], vue, [0, 480, 1000, 520], W, H).length, 3);
});

test('cheminée de toit : posée à la distance du toit, à sa taille vue', async () => {
  const { soucheToit } = await import('../modele/construire.mjs'), W = 600, H = 400, vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, W, H), nuage = { w: 60, h: 40, dans: id => id === 't' ? Array.from({ length: 60 }, (_, i) => 12 * 60 + i) : [], distance: i => { const r = vue.rayon((i % 60 + .5) * 10, (Math.floor(i / 60) + .5) * 10); return 10 / Math.hypot(r[0], r[2]); } };
  const v = soucheToit({ e: { id: 'c', boite: [480, 200, 520, 300] }, toits: [{ id: 't' }], nuage, vue, W, H }); assert.ok(v); assert.ok(Math.abs(Math.hypot(v.x, v.z) - 10) < .1); const [, haut] = vue.pixel([v.x, v.y + v.h, v.z].map((c, k) => k === 1 ? c - 1 : c)); assert.ok(Math.abs(haut / H - .2) < .02, `haut ${haut / H}`);
});

test('fenêtre cachée en bas par un objet : son haut reste droit', async () => {
  const { formeOuverture } = await import('../modele/interieur.mjs'), f = formeOuverture([[0, 3, -5], [2, 3, -5], [2, 1.6, -5], [1.2, .9, -5], [1, 0, -5], [0, 0, -5]], 2);
  assert.equal(f.pente, 0); assert.equal(f.contour.length, 4); assert.ok(f.haut > 2.8 && f.contour[2][1] === f.contour[3][1]);
});
test('distance au bord d’un plancher', async () => {
  const { versBord } = await import('../modele/lineaires.mjs'), c = [[-2, 4], [2, 4], [2, 8], [-2, 8]]; assert.ok(Math.abs(versBord(c, [0, 1]) - 4) < 1e-9); assert.equal(versBord(c, [1, 0]), null);
});

test('haut et bas d’un contour lus entre ses sommets', async () => {
  const { traverseesVerticales } = await import('../modele/construire.mjs'), l = traverseesVerticales([[0, 10], [100, 10], [100, 30], [0, 20]], 50).sort((a, b) => a - b); assert.deepEqual(l, [10, 25]); assert.deepEqual(traverseesVerticales([[0, 0], [10, 0], [10, 5]], 50), []);
});

test('un mur de côté s’arrête au coin de la façade vitrée', async () => {
  const { jusquAuCoin } = await import('../modele/exterieur.mjs'), q = [[-4, 0], [-5, 0], [-6, 2], [-6, 0]], f = [{ valeur: -4.5, etendue: [-6, -2.6] }];
  assert.deepEqual(jusquAuCoin(q, -2.5, f), q.slice(1)); assert.equal(jusquAuCoin(q, 1, f), q); assert.equal(jusquAuCoin(q, -2.5, [{ valeur: -5.5, etendue: [-6, -2.6] }]).length, 2); assert.equal(jusquAuCoin(q, -2.5, [{ valeur: -7, etendue: [-6, -2.6] }]), q);
});

test('le haut d’un garde-corps se lit entre les sommets du contour', async () => { const { coupes } = await import('../modele/lineaires.mjs'), l = coupes([[0, 2, -4], [4, 2, -4], [4, 1, -4], [0, 1, -4]], 0, 2); assert.deepEqual(l.sort(), [1, 2]); });

test('le pied d’un escalier de face recule le bord d’un plancher', async () => {
  const { reculer } = await import('../modele/exterieur.mjs'), vue = { rayon: (u, v) => [(u - 500) / 1000, (500 - v) / 1000, -1] }, c = [[-3, 6], [3, 6], [3, 12], [-3, 12]]; // image 1000 × 1000, œil à 1
  const m = v => ({ boite: [450, 600, 550, v] }); assert.ok(Math.abs(reculer(c, [m(660)], vue, .34, 1000, 1000) - (6.25 + .58) / 6) < 1e-6); assert.equal(reculer(c, [], vue, .34, 1000, 1000), 1); assert.equal(reculer(c, [m(520)], vue, .34, 1000, 1000), 1);
});
test('un garde-corps se pose sur le bord du plancher que voit l’œil', async () => {
  const { auBordDe } = await import('../modele/lineaires.mjs'), vue = { rayon: (u, v) => [u - 500, 500 - v, -1000] }, dalle = { y: .3, contour: [[-3, 6], [3, 6], [3, 12], [-3, 12]] }, P = Array.from({ length: 9 }, (_, i) => [i / 9, .7, -7.5]);
  const r = auBordDe({ boite: [450, 520, 700, 600] }, P, [{ dalle }], vue, 1000, 1000); assert.equal(r.axe, 2); assert.ok(Math.abs(r.valeur + 6.024) < 1e-6); assert.equal(auBordDe({ boite: [450, 520, 700, 600] }, P.map(p => [p[0], .7, -14]), [{ dalle }], vue, 1000, 1000), null);
});

test('un plancher ne dépasse pas le bord de son voisin de même niveau', async () => {
  const { suivre } = await import('../modele/exterieur.mjs'), c = [[0, 6], [3, 6], [3, 9], [0, 9]];
  assert.ok(Math.abs(suivre(c, .4, [{ y: .42, avant: 6.6 }]) - 1.1) < 1e-9); assert.equal(suivre(c, .4, [{ y: 1.4, avant: 6.6 }]), null); assert.equal(suivre(c, .4, [{ y: .4, avant: 6.05 }]), 1);
});

test('une baie dont chaque vitre est reconnue n’est pas construite deux fois', async () => {
  const { sansDoubles } = await import('../modele/exterieur.mjs'), f = (id, ...boite) => ({ id, boite }), grande = f('g', 0, 0, 100, 100);
  assert.deepEqual(sansDoubles([grande, f('a', 0, 0, 50, 95), f('b', 52, 0, 100, 95)]).map(e => e.id), ['a', 'b']);
  assert.equal(sansDoubles([grande, f('a', 0, 0, 50, 95), f('b', 0, 2, 50, 97)]).length, 3); // deux vitres superposées ne couvrent que la moitié
});

test('un vantail plein au milieu d’une porte vitrée ne la fait pas écarter comme doublon de ses vitres', async () => {
  const { sansDoubles } = await import('../modele/exterieur.mjs'); const porteVitree = { id: 'pv', type: 'porte vitrée', boite: [0, 0, 100, 100] }, vitreG = { id: 'vg', type: 'fenêtre', boite: [0, 0, 20, 95] }, vitreD = { id: 'vd', type: 'fenêtre', boite: [80, 0, 100, 95] }, vantail = { id: 'v', type: 'porte', boite: [25, 0, 75, 100] };
  assert.ok(sansDoubles([porteVitree, vitreG, vitreD, vantail]).some(e => e.id === 'pv')); // le vantail plein n'est pas une vitre : la porte vitrée reste
});

test('un balcon coupe un mur en deux : ses moitiés vont ensemble, deux murs sans balcon non', async () => {
  const { murSousBalcon } = await import('../modele/exterieur.mjs'), haut = { id: 'h', type: 'mur', boite: [562, 364, 606, 426] }, bas = { id: 'b', type: 'mur', boite: [550, 503, 608, 583] }, balcon = { type: 'balcon', boite: [552, 422, 645, 480] };
  assert.deepEqual(murSousBalcon([bas, haut, balcon]).map(l => l.map(e => e.id)), [['h', 'b']]); assert.equal(murSousBalcon([bas, haut]).length, 0); assert.equal(murSousBalcon([{ ...bas, boite: [300, 503, 360, 583] }, haut, balcon]).length, 0);
});

test('une vitre à côté d’un pignon n’est pas coupée par sa pente', async () => {
  const { sousPignon } = await import('../modele/exterieur.mjs'), g = { faite: -3.6, demi: 1.1 }; assert.equal(sousPignon(g, { a: -4.4, b: -2.8 }), true); assert.equal(sousPignon(g, { a: -2.4, b: -2.1 }), false);
});

test('un plancher plus haut que l’œil est à la ligne où s’arrêtent les pieds de ce qu’il porte', async () => {
  const { plancherHaut } = await import('../modele/exterieur.mjs'), rayon = v => [0, (550 - v) / 500, -1], base = { rayon, distance: 10, haut: 520, bas: 600 };
  const r = plancherHaut({ ...base, pieds: [540, 541, 540, 580] }); assert.ok(Math.abs(r.y - 1.18) < .03 && r.ligne >= 540 && r.ligne <= 541); assert.equal(plancherHaut({ ...base, pieds: [540] }), null); assert.equal(plancherHaut({ ...base, pieds: [530, 560, 590] }), null); assert.equal(plancherHaut({ ...base, pieds: [580, 581, 582] }), null);
});
test('une guirlande au bord d’un plancher garde son coin', async () => {
  const { accroches } = await import('../sortie/scene.mjs'), { points } = accroches([[-1, 0, 0], [-.5, 0, 0], [0, 0, 0], [0, 0, -1], [0, 0, -2], [0, 0, -3]], 1.4, true); assert.ok(points.some(p => Math.hypot(p[0], p[2]) < 1e-6));
});

test('les pieds de plusieurs objets d’accord entre eux donnent la hauteur du plancher', async () => {
  const { plancherDesPieds } = await import('../modele/exterieur.mjs'); assert.ok(Math.abs(plancherDesPieds([.5, .24, .51, .51, .49, .51]) - .51) < .011); assert.equal(plancherDesPieds([.5, .51]), null); assert.equal(plancherDesPieds([.2, .3, .4, .5, .6]), null);
});
test('le plancher d’un balcon est au pied de sa balustrade, son dessous au bas de la rive', async () => {
  const { balustradeDe } = await import('../modele/exterieur.mjs'), forme = (h, b) => [[300, h], [500, h + 20], [500, b + 20], [300, b]], g = { id: 'g', type: 'garde-corps', boite: [300, 350, 500, 450], contour: forme(350, 430) }, e = { type: 'balcon', boite: [300, 350, 500, 485], contour: forme(350, 465) };
  const r = balustradeDe(e, [e, g]); assert.equal(r.id, 'g'); assert.ok(Math.abs(r.pied - 440) < .01 && Math.abs(r.rive - 475) < .01); assert.equal(balustradeDe({ ...e, boite: g.boite, contour: g.contour }, [g]).rive, null); assert.equal(balustradeDe(e, [e, { ...g, boite: [100, 350, 500, 450] }]), null);
});

test('une surface plate coupée en morceaux garde l’étendue de tout son masque', () => {
  const w = 40, h = 10, bits = new Uint8Array(w * h);
  for (let y = 4; y < 8; y++) { for (let x = 2; x < 10; x++) bits[y * w + x] = 1; for (let x = 28; x < 36; x++) bits[y * w + x] = 1; }
  const masque = compresser(bits, w, h), e = { contour: [[0, 0], [1, 0], [0, 1]] }, c = contourVu(e, masque);
  const xs = c.map(p => p[0]);
  assert.ok(Math.min(...xs) <= 2.5 / w * 1000 + 1 && Math.max(...xs) >= 35.5 / w * 1000 - 1, 'le contour couvre les deux morceaux');
  assert.equal(contourVu(e, compresser(Uint8Array.from(bits.map((v, i) => v && i % w < 10 ? 1 : 0)), w, h)), e.contour, 'un seul morceau : contour inchangé');
});
