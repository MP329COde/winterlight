import test from 'node:test'; import assert from 'node:assert/strict'; import { arbreVitre, cielVitres, foretDehors, mesurerVitres, texturee } from '../sortie/dehors-vitres.mjs'; import { compresser } from '../inventaire/masques.mjs';
const w = 80, h = 80, masque = compresser(new Uint8Array(w * h).fill(1), w, h), CIEL = [190, 205, 230], BOIS = [90, 105, 125], NEIGE = [220, 230, 242];
// Ciel en haut, bois au milieu (un pixel sur deux), neige en bas ; « peindre » remplace toute la vitre par une seule couleur.
const photo = peindre => { const data = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) { const y = Math.floor(i / w); data.set(peindre ?? (y >= 65 ? NEIGE : y >= 20 && i % 2 ? BOIS : CIEL), 3 * i); } return { width: w, height: h, data }; };
const inventaire = (elements = []) => ({ elements: [{ id: 'f', type: 'fenêtre' }, ...elements], masques: { f: masque } });
const objets = [{ id: 'f', type: 'fenêtre', contour: [[-1, .4], [1, .4], [1, 2], [-1, 2]], plan: { axe: 2, valeur: -3 } }], vue = { rayon: (x, y) => [(x - w / 2) / w, (h / 2 - y) / w, -1] };
const foret = (p, plus = {}) => foretDehors({ objets, inventaire: inventaire(), photo: p, vue, metre: 1.6, vu: mesurerVitres(inventaire(), p), ...plus });

test('les vitres donnent les teintes du ciel, de la neige et des arbres, et la densité du bois', () => {
  const vu = mesurerVitres(inventaire(), photo());
  assert.deepEqual([vu.ciel, vu.neige, vu.arbre], [CIEL, NEIGE, BOIS]); assert.ok(vu.hiver); assert.ok(vu.densite > .25 && vu.densite < .35);
  // Une vitre de nuit, ou aux tons chauds (le reflet de la pièce), ne dit rien du dehors.
  assert.equal(mesurerVitres(inventaire(), photo([20, 24, 40])), null); assert.equal(mesurerVitres(inventaire(), photo([200, 140, 90])), null);
});
test('un bois dense et un sol de neige sont posés au-delà du mur percé, pas derrière un ciel nu', () => {
  assert.ok(texturee(photo(), masque));
  const b = foret(photo()); assert.ok(b.arbres >= 15, `${b.arbres} arbres`); assert.equal(b.piece.triangles.length, b.piece.uv.length);
  for (const t of b.piece.triangles) for (const p of t) assert.ok(p[2] < -3 + 1, `devant le mur : ${p}`);
  const sansSol = foret(photo(), { terre: false }); assert.ok(sansSol.piece.triangles.length < b.piece.triangles.length);
  assert.equal(foret(photo(CIEL)), null);
});
test('le bois passe derrière les arbres reconnus un par un', () => {
  const plus = foret(photo(), { devant: [[0, -40]], terre: false });
  const axe = plus.piece.triangles.flat().filter(p => Math.abs(Math.atan2(p[0], -p[2])) < .01);
  assert.ok(axe.length && axe.every(p => Math.hypot(p[0], p[2]) > 36), 'un sapin du bois cache l’arbre reconnu');
});
test('un arbre vu par la vitre et le ciel reprennent les teintes mesurées', () => {
  const vu = mesurerVitres(inventaire(), photo()), p = arbreVitre({ x: 0, y: 0, z: 0, l: 2, h: 4 }, vu, { exposure: 1, contrast: 1 });
  assert.equal(p.triangles.length, p.uv.length); assert.equal(p.lueur.data.length, p.lueur.w * p.lueur.h * 3);
  const c = cielVitres(vu, { exposure: 1, contrast: 1 }); assert.match(c.horizonColor, /^#[0-9a-f]{6}$/); assert.notEqual(c.zenithColor, c.horizonColor);
});
