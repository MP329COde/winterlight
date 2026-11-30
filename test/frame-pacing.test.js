import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FramePacer, snapVsync, vsyncsPerFrame } from '../src/frame-pacing.js';

// Générateur déterministe : la gigue des horodatages rAF ne doit pas dépendre du hasard du test.
function random(seed = 7) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}

// Simule un écran à `hz` et un GPU qui met `cost` ms par image rendue : rAF n'est rappelé
// qu'aux synchronisations où le GPU est libre. Renvoie les écarts entre images présentées
// (en synchronisations) et les pas de temps fournis au moteur.
function simulate(hz, fps, { seconds = 10, cost = 0, jitter = .6 } = {}) {
  const vsync = 1000 / hz, rnd = random();
  const pacer = new FramePacer();
  const presented = [], steps = [];
  let busyUntil = 0;
  for (let i = 1; i < hz * seconds; i++) {
    const slot = i * vsync;
    if (slot < busyUntil) continue;
    const now = slot + (rnd() - .5) * jitter;
    const dt = pacer.frame(now, fps);
    if (!dt) continue;
    presented.push(i); steps.push(dt);
    busyUntil = slot + cost;
  }
  const gaps = presented.slice(1).map((v, i) => v - presented[i]);
  return { gaps, steps, vsync };
}

const histogram = values => values.reduce((h, v) => ({ ...h, [v]: (h[v] || 0) + 1 }), {});

test('la cadence est régulière quel que soit le rapport entre écran et plafond', () => {
  for (const [hz, fps, expected] of [[60, 60, 1], [60, 30, 2], [120, 60, 2], [120, 30, 4], [144, 60, 2], [120, 120, 1]]) {
    const { gaps } = simulate(hz, fps);
    const settled = gaps.slice(20);
    const regular = settled.filter(gap => gap === expected).length / settled.length;
    assert.ok(regular > .99, `${hz} Hz / ${fps} i/s : ${JSON.stringify(histogram(settled))}`);
  }
});

test('une forte gigue des horodatages rAF ne fait pas sauter d’image', () => {
  // ±2 ms observés sous Chrome (fenêtre composée, écran ProMotion 120 Hz).
  for (const [hz, fps, expected] of [[120, 60, 2], [60, 60, 1], [144, 60, 2], [120, 30, 4]]) {
    const { gaps } = simulate(hz, fps, { jitter: 4 });
    const settled = gaps.slice(20);
    const regular = settled.filter(gap => gap === expected).length / settled.length;
    assert.ok(regular > .99, `${hz} Hz / ${fps} i/s : ${JSON.stringify(histogram(settled))}`);
  }
});

test('le pas de temps est un multiple de la période d’affichage (pas de gigue de mouvement)', () => {
  const { steps, vsync } = simulate(120, 60);
  for (const dt of steps.slice(20)) {
    const ratio = dt * 1000 / vsync;
    assert.ok(Math.abs(ratio - Math.round(ratio)) < 1e-6);
  }
});

test('la période d’affichage est ramenée aux fréquences usuelles', () => {
  assert.equal(snapVsync(1000 / 59.94), 1000 / 60);
  assert.equal(snapVsync(1000 / 121), 1000 / 120);
  assert.equal(snapVsync(23), 23);
  assert.equal(vsyncsPerFrame(60, 1000 / 144), 2);
  assert.equal(vsyncsPerFrame(500, 1000 / 60), 1);
});

test('une longue pause ne provoque pas de rafale d’images de rattrapage', () => {
  const pacer = new FramePacer();
  let now = 0;
  for (let i = 0; i < 60; i++) pacer.frame(now += 1000 / 60, 30);
  const afterPause = pacer.frame(now += 2000, 30);
  assert.ok(afterPause > 0 && afterPause <= .1);
  let rendered = 0;
  for (let i = 0; i < 4; i++) if (pacer.frame(now += 1000 / 60, 30)) rendered++;
  assert.equal(rendered, 2);
});
