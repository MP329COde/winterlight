import test from 'node:test'; import assert from 'node:assert/strict'; import { neigeSurPlan } from '../modele/banquise.mjs'; import { compresser } from '../inventaire/masques.mjs';
// Vue simple : pixel (u, v) ↔ point du plan ; l'eau est au niveau 0, la photo fait 200 × 200.
const W = 200, H = 200, vue = { rayon: (x, y) => [0, (80 - y) / 1000, -1], pixel: ([x, , z]) => [x, z] };
const photo = { data: new Uint8Array(W * H * 3), width: W, height: H };
// Neige posée sur la glace : le coin bas gauche, de 40 × 40 pixels.
const bits = new Uint8Array(W * H); for (let y = 160; y < 200; y++) for (let x = 0; x < 40; x++) bits[y * W + x] = 1;
const masque = compresser(bits, W, H);
test('la neige hors de la rive devient une nappe basse, sous 3 cm au-dessus de l’eau', () => {
  const h = neigeSurPlan({ photo, masque, surRive: () => false, vue, eau: 0, metre: 1 });
  assert.ok(h, 'une nappe est construite');
  assert.ok(h(20, -180) > .02 && h(20, -180) <= .03, `hauteur au cœur ${h(20, -180)}`);
  assert.ok(h(150, -180) <= .001, 'hors de la neige, l’eau reste nue');
});
test('une neige qui touche la rive ne fait pas de nappe sur l’eau', () => {
  assert.equal(neigeSurPlan({ photo, masque, surRive: () => true, vue, eau: 0, metre: 1 }), null);
});
test('la nappe s’éteint en douceur sur son bord, sans marche d’un pixel à l’autre', () => {
  const h = neigeSurPlan({ photo, masque, surRive: () => false, vue, eau: 0, metre: 1 }), v = Array.from({ length: 200 }, (_, x) => h(x, -180));
  assert.ok(Math.max(...v.slice(1).map((y, i) => Math.abs(y - v[i]))) < .008, 'une marche trop haute');
});
test('la neige qui touche le bord du cadre garde sa nappe jusqu’au bord', () => {
  const bordD = new Uint8Array(W * H); for (let y = 150; y < 200; y++) for (let x = 150; x < 200; x++) bordD[y * W + x] = 1;
  const h = neigeSurPlan({ photo, masque: compresser(bordD, W, H), surRive: () => false, vue, eau: 0, metre: 1 });
  assert.ok(h, 'une nappe est construite');
  assert.ok(h(190, -190) > .02, `au bord du cadre, hauteur ${h(190, -190)}`);
});
