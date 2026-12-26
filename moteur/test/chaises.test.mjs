import test from 'node:test';
import assert from 'node:assert/strict';
import { accorderChaises, taillerChaise } from '../modele/attabler.mjs';
import { SIEGES } from '../modele/fabriques/sieges.mjs';

test('une chaise mesurée trop mince ou cachée en bas garde sa taille et touche le plancher', () => {
  const v = taillerChaise({ x: 0, y: .38, z: -6, l: .3, h: .5, p: .9 }, { metre: 1, plancher: true });
  assert.equal(v.y, 0); assert.equal(v.l, .44); assert.equal(v.p, .55); assert.equal(v.h, .9);
});
test('les chaises d’une table sont tournées pareil, en miroir', () => {
  // Table longue en profondeur ; la dernière chaise, à droite, est de profil alors que les autres ne le sont pas.
  const table = { type: 'table à manger', volume: { x: 0, z: -5, l: 1.2, p: 3, lacet: 0 } }, chaise = (x, z, lacet) => ({ type: 'chaise', volume: { x, z, lacet }, pieces: [{ triangles: [[[x, 0, z + 1], [x, 1, z], [x, 0, z]]] }] });
  const C = [chaise(-1, -4, 15), chaise(-1, -5, 18), chaise(-1, -6, 12), chaise(1, -4, -100)]; accorderChaises([table, ...C], { metre: 1 });
  assert.deepEqual(C.slice(0, 3).map(c => Math.round(c.volume.lacet)), [15, 15, 15]); assert.equal(Math.round(C[3].volume.lacet), -15);
  const [a] = C[3].pieces[0].triangles[0]; assert.ok(Math.abs(Math.atan2(a[0] - 1, a[2] + 4) * 180 / Math.PI - 85) < 1e-6, 'les pièces tournent avec la chaise');
});
test('une chaise a un dossier qu’on voit : traverses et lame pleines sur la moitié haute', () => {
  const [{ triangles }] = SIEGES.chaise({ l: .46, h: .96, p: .5, couleur: [90, 60, 40] }), ys = triangles.flat().map(p => p[1]);
  assert.ok(Math.max(...ys) <= .96 + 1e-6 && Math.min(...ys) >= -1e-6);
});
