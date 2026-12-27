import test from 'node:test';
import assert from 'node:assert/strict';
import { auPoteau } from '../modele/lineaires.mjs';
import { retenirAuGardeCorps } from '../modele/retenir.mjs';
import { joindrePlancher } from '../modele/joindre-plancher.mjs';
import { cielCache } from '../sortie/lumiere.mjs';
import { teinteSansNeige } from '../sortie/plaques.mjs';
import { compresser } from '../inventaire/masques.mjs';

// Œil à 1, sans inclinaison : le pixel (u, v) voit la direction ((u - 500) / 1000, (500 - v) / 1000, -1).
const vue = { rayon: (u, v) => [(u - 500) / 1000, (500 - v) / 1000, -1] };
const garde = { id: 'g1', type: 'garde-corps', boite: [300, 400, 500, 700], contour: [[300, 400], [500, 400], [500, 700], [300, 700]] };
const poteau = { type: 'poteau', boite: [500, 100, 540, 750] };

test('un garde-corps en l’air recule jusqu’au poteau qui le termine', () => {
  const r = auPoteau(garde, { axe: 2, valeur: -3 }, [poteau], vue, 0, 1000, 1000);
  assert.ok(Math.abs(r.valeur + 4) < 1e-6); assert.equal(r.ancre, true);
  // Pied déjà au plancher, ou pas de poteau : rien ne bouge.
  assert.equal(auPoteau(garde, { axe: 2, valeur: -5 }, [poteau], vue, 0, 1000, 1000).valeur, -5);
  assert.equal(auPoteau(garde, { axe: 2, valeur: -3 }, [poteau, { id: 'g2', type: 'garde-corps', boite: [250, 500, 295, 700] }], vue, 0, 1000, 1000).valeur, -3);
  assert.equal(auPoteau(garde, { axe: 2, valeur: -3 }, [], vue, 0, 1000, 1000).valeur, -3);
});

test('un garde-corps au fond ne fait pas reculer le plancher qui est devant lui ; le plancher le rejoint de loin s’il est ancré', () => {
  const sol = [[0, 2], [2, 2], [2, 4], [0, 4]];
  assert.equal(retenirAuGardeCorps(sol, 0, { x: [0, 3], profondeur: 5, y: .1 }, 1), sol);
  assert.equal(joindrePlancher(sol, [], [{ valeur: -5.5, long: [0, 2] }], 1), sol);
  assert.equal(Math.max(...joindrePlancher(sol, [], [{ valeur: -5.5, long: [0, 2], portee: 2 }], 1).map(p => p[1])), 5.5);
});

test('un soir sans ciel visible reçoit un horizon à la mesure de la neige', () => {
  const c = cielCache('#9490a0');
  assert.equal(c.type, 'horizon'); assert.ok(c.params.light >= 2 && c.params.light <= 3);
});

test('le bois d’un plancher enneigé se lit entre les plaques', () => {
  const w = 20, h = 20, data = new Uint8Array(3 * w * h), bits = new Uint8Array(w * h).fill(1);
  for (let i = 0; i < w * h; i++) data.set(i < w * h / 2 ? [150, 146, 160] : [100, 70, 50], 3 * i);
  assert.deepEqual(teinteSansNeige(compresser(bits, w, h), { width: w, height: h, data }, '#9490a0'), [100, 70, 50]);
});
