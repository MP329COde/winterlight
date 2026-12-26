import assert from 'node:assert/strict';
import { test } from 'node:test';
import { basVu, FONDS } from '../modele/dehors.mjs';

// Caméra à la hauteur 1, regard horizontal ; un masque de 10 × 20 pixels dont le bas est au-dessus du sol.
const vue = { rayon: (x, y) => [(x - 50) / 100, (50 - y) / 100, -1] };
const masque = { w: 100, plages: Array.from({ length: 20 }, (_, i) => [(20 + i) * 100 + 45, 10]).flat() };

test('pied caché par un fond seul : l\'arbre commence là où la photo le montre', () => {
  const y = basVu({ vue, masque, D: 20, h: 8, cache: () => false }), vuBas = 1 + (50 - 39) / 100 * 20;
  assert.ok(y > 2.4 && y < vuBas, `base ${y}`);
});

test('pied caché par un élément placé devant, ou pied au sol : rien ne bouge', () => {
  assert.equal(basVu({ vue, masque, D: 20, h: 8, cache: () => true }), null);
  assert.equal(basVu({ vue, masque, D: 1, niveau: 1, h: 8, cache: () => false }), null);
});

test('la forêt et le relief, posés derrière les arbres, ne cachent rien', () => {
  for (const t of ['forêt', 'relief', 'montagne', 'neige au sol']) assert.ok(FONDS.has(t));
  assert.ok(!FONDS.has('toit'));
});
