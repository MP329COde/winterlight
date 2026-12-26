import test from 'node:test'; import assert from 'node:assert/strict'; import { habillerFoyers, sansPoses, sansTaches } from '../sortie/matieres.mjs'; import { compresser, decompresser } from '../inventaire/masques.mjs';
test('une grande tache d’ombre disparaît, le grain fin reste', () => {
  const w = 40, h = 40, data = new Uint8Array(w * h * 3), valide = new Uint8Array(w * h).fill(1); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.fill((x < 20 ? 80 : 160) + ((x + y) % 2 ? 6 : -6), 3 * (y * w + x), 3 * (y * w + x) + 3);
  const o = sansTaches(data, valide, w, h, 3), v = (x, y) => o[3 * (y * w + x)]; assert.ok(Math.abs(v(5, 5) - v(35, 5)) <= 2, 'les deux moitiés ont la même teinte'); assert.ok(Math.abs(v(5, 5) - v(6, 5)) >= 8, 'le grain reste');
});
test('la housse se lit sans le coussin posé dessus', () => {
  const w = 100, h = 100, rect = (a, b, c, d) => { const t = new Uint8Array(w * h); for (let y = b; y < d; y++) t.fill(1, y * w + a, y * w + c); return compresser(t, w, h); };
  const inv = { elements: [{ id: 's', type: 'canapé' }, { id: 'c', type: 'coussin' }], masques: { s: rect(0, 0, 50, 50), c: rect(10, 10, 20, 20) } }, b = decompresser(sansPoses('s', inv));
  assert.equal(b[15 * w + 15], 0); assert.equal(b[5 * w + 5], 1);
});

test('la cheminée prend la pierre du pan contre lequel elle est', () => {
  const carte = { matiere: 'pierre' }, pan = { type: 'mur', pierre: true, carte, panneau: { axe: 2, valeur: -5, contour: [[-1, 0], [1, 0], [1, 3], [-1, 3]] } }, foyer = z => ({ type: 'cheminée', volume: { x: 0, y: 0, z, l: 1, h: 1 } });
  const pres = foyer(-4.8), loin = foyer(-2); habillerFoyers([pan, pres, loin], 2); assert.equal(pres.etoffee, carte); assert.equal(loin.etoffee, undefined);
});

test('la pierre vaut aussi pour une cheminée sur un mur de côté', () => {
  const carte = { matiere: 'pierre' }, pan = { type: 'mur', pierre: true, carte, panneau: { axe: 0, valeur: -2, contour: [[-5, 0], [-3, 0], [-3, 3], [-5, 3]] } }, foyer = { type: 'cheminée', volume: { x: -1.8, y: 0, z: -4, l: 1, h: 1 } };
  habillerFoyers([pan, foyer], 2); assert.equal(foyer.etoffee, carte);
});
