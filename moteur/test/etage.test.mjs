import test from 'node:test'; import assert from 'node:assert/strict';
import { panDePierre, plancherDeMezzanine } from '../modele/etage.mjs';
const rampe = (id, y, z = -3.5) => ({ id, type: 'garde-corps', ligne: { plan: { axe: 2, valeur: z }, points: [[-2, y, z], [1, y, z]] }, pieces: [{ couleur: [90, 60, 40] }] }), etendue = [[-3, 3], [0, 4], [-5, 0]];
test('des garde-corps en hauteur sans plancher en reçoivent un jusqu’au mur ; au sol ou déjà portés, rien', () => {
  const m = plancherDeMezzanine([rampe('a', 2.4), rampe('b', 2.45)], { etendue, metre: 1 }); assert.equal(m.type, 'mezzanine'); assert.ok(Math.abs(m.dalle.y - 2.425) < .03); assert.ok(m.dalle.contour.some(p => p[1] === 5), 'jusqu’au mur du fond');
  assert.equal(plancherDeMezzanine([rampe('a', .9)], { etendue, metre: 1 }), null);
  assert.equal(plancherDeMezzanine([rampe('a', 2.4), { type: 'plafond', dalle: { y: 2.3, contour: [[-3, 3.3], [3, 3.3], [3, 5], [-3, 5]] } }], { etendue, metre: 1 }), null);
});
test('un muret vu dans la pièce devient un pan de pierre du sol à sa hauteur, derrière son foyer', () => {
  const P = []; for (let x = -1; x <= 1; x += .1) for (let y = 0; y <= 3; y += .15) P.push([x, y, -3]);
  const o = panDePierre({ id: 'p', couleur: '#887766' }, { nuage: { points: () => P }, objets: [{ type: 'cheminée', volume: { x: 0, z: -2.9, p: .6 } }], metre: 1 });
  assert.equal(o.type, 'mur'); assert.ok(o.pierre); assert.ok(o.panneau.valeur <= -3.19, 'passe derrière le foyer'); assert.equal(o.panneau.contour[0][1], 0); assert.ok(o.pieces[0].triangles.length > 0);
  assert.equal(panDePierre({ id: 'p', couleur: '#887766' }, { nuage: { points: () => P.slice(0, 5) }, objets: [], metre: 1 }), null);
});
test('le manteau passe devant le mur voisin, descend au sol sous son foyer, et son morceau du haut le prolonge', () => {
  const P = (y0, y1) => { const l = []; for (let x = -1; x <= 1; x += .1) for (let y = y0; y <= y1; y += .1) l.push([x, y, -3]); return l; }, mur = { type: 'mur', paroi: { axe: 2, valeur: -3.05, long: [-3, 3] } }, feu = { type: 'cheminée', volume: { x: 0, z: -2.5, p: .4 } };
  const bas = panDePierre({ id: 'a', couleur: '#887766' }, { nuage: { points: () => P(1, 2.6) }, objets: [mur, feu], metre: 1 }); assert.equal(bas.panneau.contour[0][1], 0); assert.ok(Math.abs(bas.panneau.valeur) < 3.0, 'devant le mur');
  const haut = panDePierre({ id: 'b', couleur: '#887766' }, { nuage: { points: () => P(3.5, 4.5) }, objets: [mur, feu, bas], metre: 1 }); assert.equal(haut.panneau.valeur, bas.panneau.valeur); assert.ok(haut.panneau.contour[0][1] <= Math.max(...bas.panneau.contour.map(p => p[1])) + 1e-9);
});
test('le recul derrière un foyer s’arrête devant le mur qui est derrière lui', () => {
  const P = []; for (let x = -1; x <= 1; x += .1) for (let y = 0; y <= 3; y += .15) P.push([x, y, -2]);
  const mur = { type: 'mur', paroi: { axe: 2, valeur: -2.5, long: [-3, 3] } }, feu = { type: 'cheminée', volume: { x: 0, z: -2.4, p: .6 } };
  const o = panDePierre({ id: 'p', couleur: '#887766' }, { nuage: { points: () => P }, objets: [mur, feu], metre: 1 });
  assert.ok(Math.abs(o.panneau.valeur) < 2.5, 'reste devant le mur');
  assert.ok(Math.abs(o.panneau.valeur) >= 2.35, 'mais reste au plus près du mur, devant le relief de ses lames');
});
