import test from 'node:test'; import assert from 'node:assert/strict'; import { contourVu } from '../modele/exterieur.mjs'; import { compresser } from '../inventaire/masques.mjs';
test('une porte coupée en deux par sa couronne garde toute sa hauteur', () => {
  const w = 100, h = 100, bits = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 10; x < 30; x++) if ((y >= 5 && y < 20) || (y >= 50 && y < 95)) bits[y * w + x] = 1;
  const c = contourVu({ contour: [[100, 500], [300, 500], [300, 950], [100, 950]] }, compresser(bits, w, h)), ys = c.map(p => p[1]); assert.ok(Math.min(...ys) < 60); assert.ok(Math.max(...ys) > 940);
});
