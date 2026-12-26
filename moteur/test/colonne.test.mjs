import test from 'node:test'; import assert from 'node:assert/strict'; import { colonnes, empiler } from '../modele/colonne.mjs'; import { viseur } from '../modele/nuage.mjs';
const W = 1000, H = 1000, vue = viseur({ champ: 60, inclinaison: 0, roulis: 0, cap: 0 }, W, H);
// Une colonne de cuisine à 6 de profondeur : tiroir, four, placard ; les volumes de départ sont mal placés.
const boite = (a, b) => { const p = vue.pixel([.7, b - 1, -6]), q = vue.pixel([1.3, a - 1, -6]); return [p[0], p[1], q[0], q[1]]; };
const elements = [{ id: 'tiroir', type: 'meuble de cuisine', boite: boite(0, .3) }, { id: 'four', type: 'four', boite: boite(.3, .8) }, { id: 'placard', type: 'meuble de cuisine', boite: boite(.8, 1.4) }];
const vol = (x, y, z, lacet = 0) => ({ x, y, z, l: .6, h: .3, p: .4, lacet });
test('tiroir, four et placard forment une colonne', () => { assert.deepEqual(colonnes(elements).map(g => g.map(e => e.id)), [['tiroir', 'four', 'placard']]); });
test('deux meubles sans appareil, ou côte à côte, n’en forment pas', () => {
  assert.equal(colonnes([elements[0], elements[2]]).length, 0);
  assert.equal(colonnes([elements[0], { ...elements[1], boite: elements[1].boite.map((b, k) => k % 2 ? b : b + 150) }]).length, 0);
});
test('la colonne prend la façade du meuble posé au sol et suit les hauteurs vues', () => {
  const objets = [{ id: 'tiroir', volume: vol(1, 0, -6.2, 180) }, { id: 'four', volume: vol(1.4, .4, -8, 50) }, { id: 'placard', volume: vol(1.6, 1, -9) }], b = empiler(objets, { inventaire: { elements }, vue, W, H }), [t, f, p] = objets.map(o => o.volume);
  assert.deepEqual(b, ['tiroir', 'four', 'placard']); for (const q of [f, p]) { assert.equal(q.x, t.x); assert.equal(q.z, t.z); assert.equal(q.l, t.l); }
  assert.ok(Math.cos(t.lacet * Math.PI / 180) > .99, 'façade vers la caméra'); assert.ok(Math.abs(f.y - .3) < .02 && Math.abs(f.y + f.h - .8) < .02 && Math.abs(p.y + p.h - 1.4) < .02);
});
test('sans meuble au sol, rien ne bouge', () => { const o = [{ id: 'tiroir', volume: vol(1, .6, -6) }, { id: 'four', volume: vol(1, 1, -8) }]; assert.deepEqual(empiler(o, { inventaire: { elements }, vue, W, H }), []); assert.equal(o[1].volume.z, -8); });
