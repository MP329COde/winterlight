import test from 'node:test'; import assert from 'node:assert/strict'; import { relierGardes, rangerSurMezzanine } from '../modele/mezzanine-meubles.mjs';
const garde = (id, x0, x1, z, y = 1.8) => ({ id, type: 'garde-corps', ligne: { points: [[x0, y, z], [x1, y, z]], hauteur: .5, plan: { axe: 2, valeur: z } }, pieces: [{ triangles: [[[x0, y, z], [x1, y, z], [x1, y + .5, z]]] }] });
test('deux tronçons de balustrade séparés n’en font qu’une, au plan du plus proche', () => {
  const a = garde('a', -2, -1.5, -3), b = garde('b', -.6, .3, -3.3), vue = p => p[0] / p[2], avant = vue(b.ligne.points[0]);
  const objets = [a, b]; assert.equal(relierGardes(objets, { metre: .55 }).length, 1);
  const suite = objets[2]; assert.ok(suite.deduit && a.ligne.points.length === 2);
  assert.ok(Math.abs(suite.ligne.points.at(-1)[0] - b.ligne.points[0][0]) < 1e-9 && Math.abs(b.ligne.points[0][2] + 3) < 1e-9);
  assert.ok(Math.abs(vue(b.ligne.points[0]) - avant) < 1e-9, 'à la même place sur la photo');
});
test('au rez-de-chaussée ou trop loin l’un de l’autre, rien ne change', () => {
  assert.equal(relierGardes([garde('a', -2, -1.5, -3, .4), garde('b', -.6, .3, -3, .4)], { metre: .55 }).length, 0);
  assert.equal(relierGardes([garde('a', -4, -3.5, -3), garde('b', 0, .9, -3)], { metre: .55 }).length, 0);
});
test('une bibliothèque vue au-dessus de la rive recule contre le mur du fond, de face', () => {
  const o = { id: 'bib', type: 'bibliothèque', volume: { x: -1, y: 1.5, z: -2.6, l: .5, h: .8, p: .9, lacet: -60 }, pieces: [] };
  const mezzanine = { dalle: { y: 1.8, contour: [[-2, 2.8], [2, 2.8], [2, 3.6], [-2, 3.6]] } };
  assert.equal(rangerSurMezzanine([o], { mezzanine, etendue: [[-3, 3], [0, 3], [-3.6, 0]], metre: .55, refaire: () => [] }).length, 1);
  assert.ok(o.volume.z < -3.3 && o.volume.lacet === 0 && o.volume.p <= .23 && o.volume.y >= 1.8, JSON.stringify(o.volume));
  const bas = { id: 'b', type: 'buffet', volume: { x: 0, y: 0, z: -3, l: 1, h: .4, p: .3 }, pieces: [] };
  assert.equal(rangerSurMezzanine([bas], { mezzanine, etendue: [[-3, 3], [0, 3], [-3.6, 0]], metre: .55, refaire: () => [] }).length, 0);
});
