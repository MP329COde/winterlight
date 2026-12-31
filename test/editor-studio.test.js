import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_RENDER, applyRenderOptions, maxRenderScale, paceStep, sanitizeRender, targetFps, withOption, withPreset } from '../src/editor/render-options.js';
import { DEFAULT_PREFS, sanitizePrefs, textOn } from '../src/editor/prefs.js';
import { DEFAULT_KEYS, actionOf, assignKey } from '../src/editor/keymap.js';
import { searchCommands } from '../src/editor/command-palette.js';
import { validateSettings, defaults } from '../src/settings.js';

const base = validateSettings({ ...defaults, dof: true });

test('options de rendu : valeurs inconnues ou hors bornes ramenées au défaut', () => {
  assert.deepEqual(sanitizeRender(null), { ...DEFAULT_RENDER });
  const dirty = sanitizeRender({ scale: 9, fps: 17, antialias: 'x', ao: 'oui', particles: -4, view: 'clay' });
  assert.equal(dirty.scale, 1.5);
  assert.equal(dirty.fps, 60);
  assert.equal(dirty.antialias, 'smaa');
  assert.equal(dirty.ao, false);
  assert.equal(dirty.particles, 0);
  assert.equal(dirty.view, 'clay');
});

test('préréglage puis retouche : passe en « Personnalisé », l’affichage est conservé', () => {
  const eco = withPreset({ ...DEFAULT_RENDER, stats: true }, 'eco');
  assert.equal(eco.fps, 30);
  assert.equal(eco.stats, true);
  assert.equal(withOption(eco, 'ao', true).preset, 'custom');
  assert.equal(withOption(eco, 'view', 'wire').preset, 'eco');
});

test('réglages du moteur : ombres coupées, vues techniques sans effets, valeurs valides', () => {
  const eco = applyRenderOptions(base, withPreset(DEFAULT_RENDER, 'eco'));
  assert.equal(eco.shadows, false);
  assert.equal(eco.shadowQuality, 'low');
  const clay = applyRenderOptions(base, withOption(withPreset(DEFAULT_RENDER, 'ultra'), 'view', 'clay'));
  assert.deepEqual([clay.ao, clay.bloom, clay.dof], [false, false, false]);
  const ultra = applyRenderOptions(base, withPreset(DEFAULT_RENDER, 'ultra'));
  assert.equal(ultra.dof, true);
  assert.deepEqual(validateSettings(ultra).scale, ultra.scale);
});

test('cadence et définition ne dépassent pas l’écran', () => {
  assert.equal(targetFps('max', 144), 144);
  assert.equal(targetFps(120, 60), 60);
  assert.equal(targetFps(30, 240), 30);
  assert.equal(maxRenderScale(1), 1);
  assert.equal(maxRenderScale(2), 1);
  assert.equal(maxRenderScale(3), 1.5);
  const options = withPreset(DEFAULT_RENDER, 'ultra');
  const small = applyRenderOptions(base, options, { hz: 60, dpr: 1 });
  assert.deepEqual([small.scale, small.fps, small.maxPixels], [1, 60, 8.3]);
  assert.equal(applyRenderOptions(base, options, { hz: 240, dpr: 2 }).fps, 240);
});

test('cadence maximale : la machine à la peine descend par divisions régulières, puis retente', () => {
  let state;
  for (let i = 0; i < 6; i++) state = paceStep(state, 50, 120);
  assert.equal(state.divisor, 2);
  for (let i = 0; i < 60; i++) state = paceStep(state, 60, 120);
  assert.equal(state.divisor, 1);
  for (let i = 0; i < 20; i++) state = paceStep(state, 10, 60);
  assert.equal(state.divisor, 2);
});

test('préférences : types et bornes vérifiés', () => {
  const prefs = sanitizePrefs({ theme: 'rose', gizmoSize: 40, snapRotate: 45, fov: 5, showLeft: 0 });
  assert.equal(prefs.theme, DEFAULT_PREFS.theme);
  assert.equal(prefs.gizmoSize, 1.6);
  assert.equal(prefs.snapRotate, 45);
  assert.equal(prefs.fov, 20);
  assert.equal(prefs.showLeft, true);
  assert.equal(textOn('#ffffff'), '#10140f');
  assert.equal(textOn('#10261f'), '#ffffff');
});

test('palette : mots dans le désordre, sans accents, préfixe en tête', () => {
  const commands = [{ label: 'Options de rendu', group: 'Affichage' }, { label: 'Équilibré', group: 'Rendu' }, { label: 'Rendu', group: 'Mode' }];
  assert.deepEqual(searchCommands(commands, 'equilibre').map(c => c.label), ['Équilibré']);
  assert.equal(searchCommands(commands, 'rendu')[0].label, 'Rendu');
  assert.equal(searchCommands(commands, 'affichage options').length, 1);
  assert.equal(searchCommands(commands, '').length, 3);
});

test('paramètres : couleur libre, bande complète et raccourcis cohérents', () => {
  const prefs = sanitizePrefs({ accent: '#12ab9f', railOrder: ['light', 'inconnue'], railHidden: ['add', 'weather'], keys: { hide: 'x', lock: 'x' } });
  assert.equal(prefs.accent, '#12ab9f');
  assert.equal(prefs.railOrder[0], 'light');
  assert.equal(prefs.railOrder.length, DEFAULT_PREFS.railOrder.length);
  assert.deepEqual(prefs.railHidden, ['weather']);
  assert.deepEqual(prefs.keys, DEFAULT_KEYS);
  assert.equal(sanitizePrefs({ accent: 'red' }).accent, '');
});

test('raccourcis : une touche prise est échangée, les touches réservées refusées', () => {
  const keys = assignKey(DEFAULT_KEYS, 'hide', 'f');
  assert.equal(keys.hide, 'f');
  assert.equal(keys.focus, 'h');
  assert.equal(actionOf(keys, 'F'), 'hide');
  assert.equal(assignKey(DEFAULT_KEYS, 'hide', '?'), DEFAULT_KEYS);
});
