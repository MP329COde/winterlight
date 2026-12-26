import test from 'node:test';
import assert from 'node:assert/strict';

test('un escalier qui descend au sol prouve un terrain plat, pas un escalier à mi-pente', async () => {
  const { surSolPlat } = await import('../modele/neige.mjs'); assert.equal(surSolPlat([[0, 0, -4], [0, .5, -5]]), true); assert.equal(surSolPlat([[0, .7, -4], [0, 1.2, -5]]), false); assert.equal(surSolPlat([[0, 0, -4], [0, .1, -5]]), false);
});

test('la neige passe par le pied des poteaux vus sur la photo, puis rejoint le terrain', async () => {
  const { hauteurNeige } = await import('../modele/neige.mjs'), plat = hauteurNeige({}), h = hauteurNeige({ reperes: [{ x: 2, z: -5, y: .3 }] });
  assert.ok(Math.abs(h(2, 5) - .3) < 1e-9); assert.ok(Math.abs(h(8, 5) - plat(8, 5)) < 1e-9);
});
test('la tête des poteaux donne l’épaisseur du plancher', async () => {
  const { epaisseurVue } = await import('../modele/poteaux.mjs'); assert.ok(Math.abs(epaisseurVue(1, [.6, .7, .8], 1) - .3) < 1e-9); assert.equal(epaisseurVue(1, [.99, -.5], 1), null);
});

test('le bas de la rive est la hauteur la plus répandue, et le bord se trouve le long du regard', async () => {
  const { basDeRive, bordDevant } = await import('../modele/poteaux.mjs'); assert.ok(Math.abs(basDeRive([.6, .61, .6, .59, .6, .05, .04, .8], 1, 1) - .6) < .01); assert.equal(basDeRive([.2, .4, .6, .8], 1, 1), null);
  assert.ok(Math.abs(bordDevant([[-1, 4], [1, 4], [1, 6], [-1, 6]], [0, 0, -1]) - 4) < 1e-9); assert.equal(bordDevant([[-1, 4], [1, 4], [1, 6], [-1, 6]], [1, 0, 0]), null);
});
