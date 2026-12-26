import test from 'node:test';
import assert from 'node:assert/strict';
import { depuisGeocalib, depuisProfondeur } from '../mesures/reseaux.mjs';
import { temoigner } from '../mesures/camera.mjs';

test('conversions de repère', () => {
  assert.deepEqual(depuisGeocalib({ champ: 40, pitch: 3, roll: 1 }), { source: 'GeoCalib', champ: 40, inclinaison: 3, roulis: -1 });
  assert.ok(Math.abs(depuisProfondeur({ fy: .5 }).champ - 90) < 1e-9);
});

test('un témoin aide sans pouvoir tout imposer', () => {
  const c = champ => ({ champ, inclinaison: 0, roulis: 0 }), temoin = [{ champ: 40 }];
  assert.equal(temoigner(c(40)), 0);
  assert.ok(temoigner(c(40), temoin) > temoigner(c(48), temoin));
  assert.ok(temoigner(c(100), temoin) > -7);
});
