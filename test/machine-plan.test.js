import test from 'node:test';
import assert from 'node:assert/strict';
import { PRIORITIES, planMachine, estimateFrameMs } from '../src/machine-plan.js';
import { defaults, validateSettings } from '../src/settings.js';
import { visualKey } from '../src/photo-bake.js';

const strong = { cores: 14, pixels: 5, refresh: 120, integrated: false };
const weak = { cores: 4, pixels: 2.1, refresh: 60, integrated: true };
const bench = ms => ({ ms, level: 'balanced', megapixels: .92 });

test('le silence et la batterie bornent la charge et la cadence', () => {
  const quality = planMachine(strong, bench(1.5), 'quality');
  const quiet = planMachine(strong, bench(5), 'quiet');
  const battery = planMachine(strong, bench(5), 'battery');
  assert.equal(quality.level, 'ultra');
  assert.ok(quiet.load <= PRIORITIES.quiet.load && battery.load <= PRIORITIES.battery.load);
  assert.equal(quiet.fps, 30);
  assert.equal(battery.settings.batteryMode, 'pause');
});

test('une machine lente descend de niveau puis de cadence', () => {
  const plan = planMachine(weak, bench(150), 'balanced');
  assert.equal(plan.level, 'minimal');
  assert.ok(plan.fps < 30);
  assert.equal(planMachine({ ...weak, software: true }, bench(5), 'quality').level, 'minimal');
});

test('un niveau choisi par l’utilisateur est respecté', () => {
  assert.equal(planMachine(weak, bench(60), 'quality', 'high').level, 'high');
});

test('chaque plan survit à la validation sans valeur rejetée', () => {
  for (const priority of Object.keys(PRIORITIES)) {
    for (const info of [strong, weak]) {
      const { settings } = planMachine(info, bench(12), priority);
      const valid = validateSettings({ ...defaults, ...settings });
      for (const [key, value] of Object.entries(settings)) assert.equal(valid[key], value, `${priority} ${key}`);
    }
  }
  assert.ok(estimateFrameMs(bench(10), 'high', 5) > estimateFrameMs(bench(10), 'economy', 5));
});

test('les réglages d’adaptation ne font pas abandonner les boucles précalculées', () => {
  const changed = { ...defaults, priority: 'quiet', adaptAo: false, adaptScale: false, adaptSnow: false, adaptFps: false, adaptMinScale: .8 };
  assert.equal(visualKey(changed), visualKey(defaults));
});

test('sans mesure, le niveau déduit garde sa propre cadence', () => {
  const plan = planMachine(weak, null, 'balanced');
  assert.equal(plan.level, 'economy');
  assert.equal(plan.fps, 15);
  assert.equal(plan.settings.profile, 'economy');
  assert.equal(planMachine({ ...weak, software: true }, null, 'quality').fps, 10);
});
