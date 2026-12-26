import test from 'node:test'; import assert from 'node:assert/strict';
import { crete, draper, garnir, ranger, surDossier } from '../modele/garnir.mjs';
import { viseur } from '../modele/nuage.mjs';
const S = { x: 0, y: 0, z: -4, l: 2.2, h: .9, p: .9, lacet: 0 }, vue = viseur({ champ: 60, inclinaison: 0, roulis: 0, cap: 0 }, 1000, 1000), vers = p => p.map((v, k) => k === 1 ? v - 1 : v);
test('un coussin se range sur l’assise, contre le dossier, à une taille crédible', () => {
  const v = { x: 3, y: 2, z: -9, l: 1.2, h: .2, p: .4, lacet: 50 }, [a, b] = ranger(S, [{ volume: v, rayon: vers([.4, .7, -4.13]) }, { volume: v, rayon: vers([.45, .7, -4.13]) }], 1);
  assert.ok(Math.abs(a.x - .4) < .05); assert.ok(Math.abs(a.y - .47 * .9) < 1e-9); assert.ok(a.l <= .68 && a.h >= .36); assert.ok(a.z > -4.13 && a.z < -3.7); assert.ok(b.z > a.z + .1);
});
test('le canapé tourné garde ses coussins dans son repère', () => { const s = { ...S, lacet: 90 }, [a] = ranger(s, [{ volume: { x: 0, y: 0, z: 0, l: .5, h: .5, p: .1 }, rayon: vers([-.126, .7, -4.5]) }], 1); assert.ok(Math.abs(a.z + 4.5) < .05); assert.ok(a.x > -.13 && a.x < .3); assert.ok(surDossier(s, [-.126, 0, -4.5])); });
test('un plaid pend de la crête la plus proche de lui sur la photo', () => {
  const p = vue.pixel(vers([1.05, .56, -3.9])), c = crete(S, vue, p); assert.equal(c.sur, 'accoudoir'); assert.ok(Math.abs(c.p[0] - .99) < .02); assert.equal(crete(S, vue, vue.pixel(vers([0, .88, -4.3]))).sur, 'dossier');
  const y = draper(S, c, .6, .35, 1).flat().map(q => q[1]); assert.ok(Math.max(...y) > .55 && Math.min(...y) < .3 && Math.min(...y) > 0);
});
test('sans canapé, rien ne bouge', () => { const o = [{ id: 'c', type: 'coussin', volume: { x: 1 }, pieces: [] }]; garnir(o, { inventaire: { elements: [] }, vue, W: 1000, H: 1000, metre: 1 }); assert.equal(o[0].volume.x, 1); });

test('un canapé bas garde ses gros coussins en dossiers, et les petits devant eux', async () => {
  const { attribuer, dossiers, estDossier, memeEtoffe } = await import('../modele/garnir.mjs'), s = { x: 0, y: 0, z: -4, l: 2.4, h: .8, p: 1, lacet: 0, bas: true }, { places, avant } = dossiers(s, 1);
  assert.equal(places.length, 2); assert.ok(places[0].x < 0 && places[1].x > 0); assert.ok(places.every(p => p.y + p.h > s.h && p.z < -4)); assert.ok(avant < .2);
  const c = { type: 'canapé', couleur: '#80634e', aire: 3.6 }; assert.ok(estDossier({ type: 'coussin', couleur: '#9b795d', aire: .8 }, c)); assert.ok(!estDossier({ type: 'coussin', couleur: '#9b795d', aire: .1 }, c)); assert.ok(!memeEtoffe({ couleur: '#2a4a90' }, c));
  const boite = p => { const q = [-1, 1].flatMap(a => [0, 1].map(b => vue.pixel([p.x + a * p.l / 2, p.y + b * p.h - 1, p.z]))); return [0, 1].map(k => Math.min(...q.map(v => v[k]))).concat([0, 1].map(k => Math.max(...q.map(v => v[k])))); };
  const qui = attribuer(places, s, [{ id: 'b', boite: boite(places[1]) }, { id: 'a', boite: boite(places[0]) }], vue, [1000, 1000]); assert.equal(qui.get(0), 'a'); assert.equal(qui.get(1), 'b');
});
test('le second dossier est cherché parmi les coussins de l’étoffe du canapé', async () => {
  const { autresDossiers } = await import('../modele/garnir.mjs'), s = { type: 'canapé', aire: 3, couleur: '#957764' }, c = (id, couleur, aire = .2) => ({ id, type: 'coussin', couleur, aire }), gros = c('a', '#a48874', .6), l = [gros, c('b', '#c09c80'), c('c', '#462c18'), c('d', '#c09c80', .01)];
  assert.deepEqual(autresDossiers(l, s, [gros]).map(q => q.id), ['b']);
});
test('un coussin jeté prend l’angle que montre la photo, sans sortir du canapé', async () => {
  const { caler } = await import('../modele/garnir.mjs'), s = { x: 0, y: 0, z: -4, l: 2.4, h: .8, p: 1, lacet: 90 }, D = 4, projeter = ([x, y, z]) => [500 + x / -z * 1000, 500 - (y - 1.6) / -z * 1000], depart = { x: 0, y: .37, z: -4, l: .5, h: .44, p: .15, lacet: 90 };
  const face = caler(s, depart, [480, 700, 620, 820], projeter, 1, -.14), bord = caler(s, depart, [500, 700, 545, 820], projeter, 1, -.14); assert.ok(Math.abs(face.lacet - 90) >= 50, `${face.lacet}`); assert.ok(Math.abs(bord.lacet - 90) <= 25, `${bord.lacet}`);
  for (const v of [face, bord]) assert.ok(Math.abs(v.z + 4) < 1.2 && Math.abs(v.x) < .5);
});
test('un canapé d’angle a deux ailes qui se rejoignent au coin et regardent vers l’intérieur ; un canapé droit n’en a qu’une', async () => {
  const { ailes } = await import('../modele/garnir.mjs'), v = { x: 2, y: 0, z: -5, l: 3, h: .85, p: 2.4, lacet: 0 }; assert.equal(ailes(v, null, 1).length, 1);
  for (const [nom, s] of [['canapé d’angle à droite', 1], ['canapé d’angle à gauche', -1]]) { const [f, c] = ailes(v, nom, 1); assert.ok(f.z < v.z && Math.abs(f.x - v.x) < 1e-9); assert.ok((c.x - v.x) * s > .9); const a = c.lacet * Math.PI / 180; assert.ok(Math.sin(a) * -s > .99, 'tournée vers le milieu'); }
});
