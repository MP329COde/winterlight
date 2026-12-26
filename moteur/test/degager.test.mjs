import assert from 'node:assert/strict';
import test from 'node:test';
import { couperMur } from '../modele/degager.mjs';

const mur = { axe: 2, valeur: -5, contour: [[-4, 0], [4, 0], [4, 3], [-4, 3]] }, ligne = { points: [[4, 0, -10], [8, 0, -10]], hauteur: 1 }; // vu à travers le mur de x = 2 à 4
const bornes = c => { const u = c.map(p => p[0]); return [Math.min(...u), Math.max(...u)]; };
test('le bout de mur qui cache un garde-corps vu est coupé', () => { const [a, b] = bornes(couperMur(mur, [], ligne)); assert.equal(a, -4); assert.ok(Math.abs(b - 1.98) < .01, `${b}`); });
test('la coupe s’arrête à la fenêtre', () => { const [, b] = bornes(couperMur(mur, [[1, 2.5]], ligne)); assert.ok(Math.abs(b - 2.56) < .01, `${b}`); });
test('un garde-corps devant le mur, ou hors de sa vue, ne change rien', () => { assert.equal(couperMur(mur, [], { points: [[1, 0, -4], [3, 0, -4]], hauteur: 1 }), null); assert.equal(couperMur(mur, [], { points: [[20, 0, -10], [24, 0, -10]], hauteur: 1 }), null); });

test('un objet vu dehors est ramené devant la façade que son regard traverse', async () => {
  const { devantMurs } = await import('../modele/degager.mjs'), mur = { axe: 2, valeur: -10, contour: [[-3, 0], [3, 0], [3, 3], [-3, 3]] }, v = { x: 0, y: .5, z: -12, l: 1, h: 1, p: 1 };
  const k = devantMurs(v, [mur]); assert.ok(12 * k + k / 2 < 10 && 12 * k > 9); assert.equal(devantMurs({ ...v, z: -8 }, [mur]), 1); assert.equal(devantMurs({ ...v, x: 9 }, [mur]), 1);
});
