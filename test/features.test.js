import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDayCycle, dayPhase } from '../src/day-cycle.js';
import { createHistory } from '../src/settings-history.js';
import { searchSettings } from '../src/settings-search.js';
import { pickTargets } from '../src/pick-target.js';
import { accelerator, actionFor, nextScene } from '../src/shortcuts.js';
import { enabledMoments, nextDelay } from '../src/moments.js';
import { defaults, validateSettings } from '../src/settings.js';
import { bakeKey } from '../src/photo-bake.js';

const at = hour => new Date(2026, 11, 23, Math.floor(hour), (hour % 1) * 60);

test('les effets facultatifs sont désactivés et ne changent pas la boucle précalculée', () => {
  for (const key of ['dayCycle', 'sceneFade', 'momentSleigh', 'momentDeer', 'momentStar', 'globalShortcuts']) assert.equal(defaults[key], false, key);
  assert.equal(defaults.soundSource, 'synthetic');
  assert.equal(bakeKey(validateSettings({ ...defaults, momentStar: true, soundSource: 'recorded', pinPreview: false })), bakeKey(validateSettings(defaults)));
  assert.equal(validateSettings({ shortcutNext: 'N' }).shortcutNext, defaults.shortcutNext);
});

test('heure réelle : quatre moments, la nuit et l’option coupée ne changent rien', () => {
  assert.deepEqual([at(7), at(12), at(17), at(22), at(3)].map(dayPhase), ['dawn', 'day', 'dusk', 'night', 'night']);
  const settings = { ...defaults, dayCycle: true };
  assert.equal(applyDayCycle(settings, at(12)).skyMood, 'day');
  assert.equal(applyDayCycle(settings, at(22)), settings);
  assert.equal(applyDayCycle(defaults, at(12)), defaults);
});

test('annuler et rétablir ne touchent que les réglages modifiés, un glissement compte pour une étape', () => {
  const history = createHistory({ keys: ['wind', 'snow'] });
  history.record({ wind: 0, snow: true }, { wind: .2, snow: true }, 1000);
  history.record({ wind: .2, snow: true }, { wind: .5, snow: true }, 1100);
  history.record({ wind: .5, snow: true }, { wind: .5, snow: false }, 1200);
  assert.deepEqual(history.undo(), { snow: true });
  assert.deepEqual(history.undo(), { wind: 0 });
  assert.equal(history.undo(), null);
  assert.deepEqual(history.redo(), { wind: .5 });
});

test('recherche sans accents, au pluriel, le titre d’abord', () => {
  const entries = [{ title: 'Lumière', extra: 'des bougies' }, { title: 'Bougies', extra: 'manteau' }, { title: 'Neige', extra: '' }];
  assert.deepEqual(searchSettings(entries, 'bougie').map(entry => entry.title), ['Bougies', 'Lumière']);
  assert.equal(searchSettings(entries, 'lumiere')[0].title, 'Lumière');
  assert.deepEqual(searchSettings(entries, 'x'), []);
});

test('clic sur un objet : le réglage correspondant', () => {
  assert.equal(pickTargets(['', 'sleeping-cat']).control, 'pet');
  assert.equal(pickTargets(['hearth-slab', 'hearth']).control, 'hearthModel');
  assert.equal(pickTargets(['tree-baubles', 'decorated-tree']).control, 'ornamentPalette');
  assert.equal(pickTargets(['', 'inconnu']), null);
});

test('raccourcis : combinaisons et scène suivante', () => {
  const event = { code: 'KeyN', ctrlKey: true, altKey: true };
  assert.equal(accelerator(event, false), 'CommandOrControl+Alt+N');
  assert.equal(actionFor(event, defaults, false), 'next');
  assert.equal(accelerator({ code: 'KeyN' }, false), null);
  assert.deepEqual(nextScene({ favorites: ['forest', 'tree'], scene: 'forest' }, []), { scene: 'tree' });
  assert.deepEqual(nextScene({ favorites: [], scene: 'photo', photoIndex: 0 }, ['photo']), { scene: 'photo', photoIndex: 1 });
});

test('moments rares : seuls les activés, le renne demande une fenêtre', () => {
  assert.deepEqual(enabledMoments(defaults, true), []);
  assert.deepEqual(enabledMoments({ momentDeer: true, momentStar: true }, false), ['star']);
  assert.equal(nextDelay('often', () => 0), 30);
});
