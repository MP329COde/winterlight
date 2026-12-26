import test from 'node:test';
import assert from 'node:assert/strict';
import { couleurCorps } from '../sortie/lumiere.mjs';

test('la couleur d’une lanterne se lit sur le corps de sa lampe, sans son reflet blanc', () => {
  // Huit pixels : six ambre et deux reflets blancs très clairs (les plus lumineux, ignorés).
  const data = new Uint8Array([230, 185, 121, 228, 182, 118, 226, 180, 116, 224, 178, 112, 222, 176, 110, 220, 174, 108, 255, 255, 250, 255, 255, 252]);
  const photo = { data, width: 8, height: 1 };
  const masque = { plages: [0, 8] };
  const c = couleurCorps(photo, masque);
  assert.ok(c, 'une couleur est rendue');
  assert.ok(c[0] > c[1] && c[1] > c[2], 'la teinte reste chaude');
  assert.ok(c[0] < 240, 'le reflet blanc ne blanchit pas la lampe');
});

test('une lampe trop petite pour une couleur ne donne rien', () => {
  const photo = { data: new Uint8Array([200, 150, 100]), width: 1, height: 1 };
  assert.equal(couleurCorps(photo, { plages: [0, 1] }), null);
});
