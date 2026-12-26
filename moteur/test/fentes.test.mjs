import test from 'node:test';
import assert from 'node:assert/strict';
import { fentes } from '../sortie/fentes.mjs';

// Photo 40 × 40 : eau sombre partout ; une ligne claire fine (ou une tache claire large) selon le cas.
function photo(trace) {
  const W = 40, H = 40, data = new Uint8Array(W * H * 3).fill(60);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (trace(x, y)) data.fill(235, 3 * (y * W + x), 3 * (y * W + x) + 3);
  return { data, width: W, height: H };
}
const masque = { w: 40, h: 40, plages: [0, 1600] };

test('une glace lisse, sans ligne claire, n’a pas de fentes', () => {
  assert.equal(fentes(photo(() => false), masque), 0);
});

test('une ligne claire fine dans l’eau compte comme fente, une tache large non', () => {
  const ligne = fentes(photo((x, y) => y === 20 && x > 4 && x < 36), masque);
  assert.ok(ligne > .02, `ligne : ${ligne}`);
  const tache = fentes(photo((x, y) => x > 10 && x < 30 && y > 10 && y < 30), masque);
  assert.ok(tache < .005, `tache : ${tache}`);
});

test('sans photo ou masque de même taille, rien n’est mesuré', () => {
  assert.equal(fentes(null, masque), null);
  assert.equal(fentes(photo(() => false), { w: 10, h: 10, plages: [0, 100] }), null);
});


test('une glace claire et givrée garde l’aspect glacé, même sans fente', () => {
  const p = photo(() => false); p.data.fill(150);
  assert.equal(fentes(p, masque), null);
});
