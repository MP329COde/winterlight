import test from 'node:test';
import assert from 'node:assert/strict';
import { redresser } from '../modele/piece.mjs';
const rayon = (x, z) => [x / -z, 0, -1], nuage = (f) => Array.from({ length: 60 }, (_, i) => f(i / 59));
test('un pan de face pris pour le mur de côté retrouve sa direction', () => {
  assert.equal(redresser(0, nuage(t => [-8 + 1.7 * t, 1, -21 - 2 * t]), rayon(-8, -22), rayon(-6.3, -22)), 2);
});
test('un vrai mur de côté, même court, garde la sienne', () => {
  assert.equal(redresser(0, nuage(t => [-8 + .1 * t, 1, -10 - 6 * t]), rayon(-8, -10), rayon(-8, -16)), 0); assert.equal(redresser(2, nuage(t => [-3 + 6 * t, 1, -15]), rayon(-3, -15), rayon(3, -15)), 2);
});

test('relief indécis : la forme vue sur la photo tranche', () => {
  const p = nuage(t => [-2.6 + 1.2 * t, 1, -11 - .8 * t]); assert.equal(redresser(null, p, rayon(-2.6, -11.4), rayon(-1.3, -11.4)), 2);
});
test('une crédence claire ne se fond pas dans le bois qui l’entoure', async () => {
  const { contraste } = await import('../modele/piece.mjs'), m = couleur => ({ type: 'mur', couleur }); assert.ok(contraste(m('#e6b682'), m('#7f4f29'))); assert.ok(!contraste(m('#794b2a'), m('#6b4023'))); assert.ok(!contraste({ type: 'fenêtre', couleur: '#ffffff' }, m('#6b4023')));
});
