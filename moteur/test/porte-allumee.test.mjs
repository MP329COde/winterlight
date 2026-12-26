import test from 'node:test';
import assert from 'node:assert/strict';
import { zoneLumineuse } from '../modele/exterieur.mjs';
import { compresser } from '../inventaire/masques.mjs';

// Une porte de 100 × 100 pixels, photo à la même échelle ; couleur(x, y) donne le RVB de chaque pixel.
const N = 100, porte = (couleur) => { const bits = new Uint8Array(N * N); for (let y = 10; y < 90; y++) for (let x = 20; x < 80; x++) bits[y * N + x] = 1; const data = new Uint8Array(N * N * 3); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) data.set(couleur(x, y), 3 * (y * N + x)); return { photo: { width: N, height: N, data }, masque: compresser(bits, N, N) }; };
const bois = [110, 70, 40], feu = [250, 210, 140];

test('une porte dont une zone est lumineuse et chaude a cette zone, et seulement elle', () => {
  const { photo, masque } = porte((x, y) => x >= 40 && x < 60 && y >= 30 && y < 50 ? feu : bois), z = zoneLumineuse(photo, masque);
  assert.ok(z, 'zone trouvée'); const [x0, y0, x1, y1] = z.boite;
  assert.ok(Math.abs(x0 - 400) <= 10 && Math.abs(x1 - 590) <= 10 && Math.abs(y0 - 300) <= 10 && Math.abs(y1 - 490) <= 10, `boîte ${z.boite}`);
  assert.ok(z.couleur[0] > 200 && z.couleur[0] > z.couleur[2] * 1.3);
});
test('une porte sombre, ou éclairée uniformément par une lampe, ne devient pas lumineuse', () => {
  assert.equal(zoneLumineuse(...Object.values(porte(() => [40, 25, 20]))), null, 'porte sombre');
  assert.equal(zoneLumineuse(...Object.values(porte(() => [230, 190, 130]))), null, 'éclairage uniforme');
  assert.equal(zoneLumineuse(...Object.values(porte((x, y) => y < 50 ? [200, 200, 200] : bois))), null, 'clair mais pas chaud');
});
