import test from 'node:test';
import assert from 'node:assert/strict';
import { boites, juger, positions } from '../rendu/positions.mjs';
test('un élément est juste s’il est au bon endroit et à la bonne taille', () => {
  assert.equal(juger([100, 100, 200, 200], [105, 98, 203, 204]).etat, 'juste'); assert.equal(juger([100, 100, 200, 200], [150, 100, 250, 200]).etat, 'décalé'); assert.equal(juger([100, 100, 200, 200], [60, 60, 240, 240]).etat, 'taille'); assert.equal(juger([1, 1, 2, 2], undefined).etat, 'invisible');
});
test('absent, caché ou décalé : rien n’est pardonné', () => {
  const e = (id, type, boite) => ({ id, type, boite }), r = positions({ elements: [e('m', 'mur', [0, 0, 500, 500]), e('a', 'chaise', [0, 0, 100, 100]), e('b', 'chaise', [0, 0, 100, 100])], construits: new Set(['m', 'a']), rendues: new Map([['m', [0, 0, 500, 500]]]) });
  assert.equal(r.piece, 1); assert.equal(r.objets, 0); assert.deepEqual(r.liste.map(o => o.etat), ['juste', 'invisible', 'absent']);
});
test('la boîte d’un élément ignore un pixel égaré', () => {
  const ids = new Int32Array(100 * 100).fill(-1); for (let y = 20; y < 60; y++) for (let x = 30; x < 70; x++) ids[y * 100 + x] = 0; ids[9999] = 0; assert.deepEqual(boites(ids, 100, 100).get(0), [300, 200, 700, 600]);
});
test('un mur dessiné sous un autre nom compte seulement s’il est vraiment à sa place', async () => {
  const { positionsApplication, racine } = await import('../rendu/positions.mjs'), w = 100, h = 100, ids = new Uint16Array(w * h), plages = []; for (let y = 20; y < 60; y++) { plages.push(y * w + 10, 40); for (let x = 10; x < 50; x++) ids[y * w + x] = 1; }
  const e = { id: 'mur-1', type: 'mur', boite: [100, 200, 500, 600] }, M = { 'mur-1': { w, h, plages } }; assert.equal(positionsApplication({ elements: [e], masques: M, ids, noms: ['facade-1'], w, h }).total, 1); assert.equal(positionsApplication({ elements: [e], masques: M, ids, noms: ['sol-1'], w, h }).liste[0].etat, 'absent');
  assert.equal(racine('mur-1-lames', new Set(['mur-1'])), 'mur-1'); assert.equal(racine('ciel', new Set(['mur-1'])), 'ciel');
});

test('le bas d’un arbre perdu dans la forêt ne le juge pas, sa cime et sa place oui', async () => {
  const { positionsApplication } = await import('../rendu/positions.mjs'), w = 100, h = 100, rect = (x0, y0, x1, y1) => ({ w, h, plages: Array.from({ length: y1 - y0 }, (_, i) => [(y0 + i) * w + x0, x1 - x0]).flat() }), peindre = (x0, y0, x1, y1) => { const d = new Uint16Array(w * h); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) d[y * w + x] = 1; return d; };
  const elements = [{ id: 'conifere-1', type: 'conifère', boite: [400, 200, 500, 400] }, { id: 'foret-1', type: 'forêt', boite: [0, 400, 1000, 800] }], masques = { 'conifere-1': rect(40, 20, 50, 40), 'foret-1': rect(0, 40, 100, 80) }, etat = d => positionsApplication({ elements, masques, ids: d, noms: ['conifere-1'], w, h }).liste[0].etat;
  assert.equal(etat(peindre(40, 20, 50, 80)), 'juste'); assert.equal(etat(peindre(60, 20, 70, 80)), 'décalé'); assert.notEqual(etat(peindre(40, 5, 50, 80)), 'juste');
});

test('le vide entre deux barreaux compte comme la rambarde, pas ce qui est à côté', async () => {
  const { combler } = await import('../rendu/positions.mjs'), b = Int32Array.from([-1, -1, -1, 90, 40, 40, 90, 40, 40, 90, -1, -1, -1]); assert.deepEqual([...combler(b, 2)], [-1, -1, -1, 90, 90, 90, 90, 90, 90, 90, -1, -1, -1]);
});

test('un balcon vu avec son garde-corps se compare aux deux ; sans garde-corps rendu, ou trop étroit, il reste faux', async () => {
  const { positionsApplication } = await import('../rendu/positions.mjs'), w = 100, h = 100, rect = (x0, y0, x1, y1) => ({ w, h, plages: Array.from({ length: y1 - y0 }, (_, i) => [(y0 + i) * w + x0, x1 - x0]).flat() });
  const elements = [{ id: 'balcon-1', type: 'balcon', boite: [100, 200, 700, 500] }, { id: 'garde-corps-1', type: 'garde-corps', boite: [100, 200, 700, 460] }], masques = { 'balcon-1': rect(10, 20, 70, 50), 'garde-corps-1': rect(10, 20, 70, 46) };
  const juge = (x1, garde) => { const ids = new Uint16Array(w * h); for (let x = 10; x < 70; x++) for (let y = 20; y < 50; y++) if (y < 45 ? garde : x < x1) ids[y * w + x] = y < 45 ? 2 : 1; return positionsApplication({ elements, masques, ids, noms: ['balcon-1', 'garde-corps-1'], w, h }).liste[0].etat; };
  assert.equal(juge(70, true), 'juste'); assert.notEqual(juge(70, false), 'juste'); assert.notEqual(juge(30, true), 'juste');
});
