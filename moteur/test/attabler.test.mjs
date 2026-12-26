import test from 'node:test'; import assert from 'node:assert/strict'; import { attabler, rangee } from '../modele/attabler.mjs'; import { viseur } from '../modele/nuage.mjs';
const W = 1000, H = 1000, vue = viseur({ champ: 60, inclinaison: 0, roulis: 0, cap: 0 }, W, H), px = (x, y, z) => vue.pixel([x, y - 1, z]);
// Quatre chaises devant une table légèrement en biais, à 6 de profondeur ; unité = mètre.
const chaise = (id, x, z) => { const p = px(x, 0, z), q = px(x, .8, z); return { id, type: 'chaise', boite: [p[0] - 25, q[1], p[0] + 25, p[1]] }; }, pente = .15;
const C = [-1.2, -.4, .4, 1.2].map((x, k) => chaise(`c${k}`, x, -6 + x * pente)), bas = Math.max(...C.map(c => c.boite[3]));
const table = { id: 't', type: 'table à manger', boite: [px(-1.6, .7, -6.8)[0], px(0, .75, -7)[1], px(1.6, .7, -6.6)[0], bas] };
test('la rangée ignore une chaise isolée', () => { const r = rangee([[0, 0], [1, .1], [2, .2], [1.5, -2]], .2); assert.deepEqual(r.dans, [0, 1, 2]); });
test('la table suit la rangée de chaises, derrière elle', () => {
  const o = attabler({ elements: [table, ...C], vue, W, H, metre: 1 }), t = o.get('t'); assert.ok(t); assert.ok(t.z < -6.4 && t.z > -7.2, String(t.z)); assert.ok(t.l > 2.6 && t.l < 3.8, String(t.l));
  const a = t.lacet * Math.PI / 180, axe = [Math.cos(a), -Math.sin(a)]; assert.ok(Math.abs(axe[1] / axe[0] - pente) < .04, 'axe');
});
test('chaque chaise regarde la table et reste hors du plateau', () => {
  const o = attabler({ elements: [table, ...C], vue, W, H, metre: 1 }), t = o.get('t'); for (const c of C) { const q = o.get(c.id), a = q.lacet * Math.PI / 180, dx = t.x - q.x, dz = t.z - q.z, ta = t.lacet * Math.PI / 180, w = -dx * Math.sin(ta) - dz * Math.cos(ta); assert.ok(Math.sin(a) * dx + Math.cos(a) * dz > 0); assert.ok(Math.abs(w) > t.p / 2, `${c.id} ${w}`); }
});
test('avec deux chaises seulement, rien n’est déduit', () => { assert.equal(attabler({ elements: [table, C[0], C[1]], vue, W, H, metre: 1 }).size, 0); });
test('une chaise au bout de la table la regarde dans sa longueur', () => {
  const b = chaise('bout', 1.62, -6.75), o = attabler({ elements: [table, ...C, b], vue, W, H, metre: 1 }), q = o.get('bout'), t = o.get('t'); assert.ok(q); const a = q.lacet * Math.PI / 180, ta = t.lacet * Math.PI / 180;
  assert.ok(Math.sin(a) * Math.cos(ta) - Math.cos(a) * Math.sin(ta) < -.95, 'tournée vers la gauche, le long de la table');
});
