import test from 'node:test';
import assert from 'node:assert/strict';
import { pauseReasons, wallpaperSettings, nextMemoryStep } from '../src/host-rules.js';
import { defaults, validateSettings } from '../src/settings.js';

const settings = validateSettings({ ...defaults, pauseOnHeat: true, gpuTempLimit: 85, pauseOnLoad: true, cpuLoadLimit: 90 });

test('la chaleur du GPU met en pause avec hystérésis et durée minimale', () => {
  let state = pauseReasons({ gpuTemp: 86 }, settings, undefined, 0);
  assert.deepEqual(state.reasons, ['gpu-heat']);
  state = pauseReasons({ gpuTemp: 82 }, settings, state, 40000);
  assert.deepEqual(state.reasons, ['gpu-heat'], 'reste en pause tant que la marge n’est pas franchie');
  state = pauseReasons({ gpuTemp: 78 }, settings, state, 50000);
  assert.deepEqual(state.reasons, []);
});

test('plein écran, batterie et état thermique', () => {
  assert.deepEqual(pauseReasons({ fullscreen: true }, settings).reasons, ['fullscreen']);
  assert.deepEqual(pauseReasons({ onBattery: true }, { ...settings, batteryMode: 'pause' }).reasons, ['battery']);
  assert.deepEqual(pauseReasons({ thermal: 2 }, settings).reasons, ['thermal']);
  assert.deepEqual(pauseReasons({ cpuLoad: 95 }, settings).reasons, ['cpu-load']);
  assert.deepEqual(pauseReasons({ gpuTemp: 99 }, { ...settings, pauseOnHeat: false }).reasons, []);
});

test('le mode batterie économe et la mémoire réduisent le rendu', () => {
  const eco = wallpaperSettings({ ...settings, profile: 'ultra', fps: 120, wallpaperFps: 120 }, { onBattery: true });
  assert.ok(eco.fps <= 15 && !eco.bloom && eco.maxPixels <= .9);
  const reduced = wallpaperSettings({ ...settings, maxPixels: 8.3, textureQuality: 'high' }, {}, 2);
  assert.equal(reduced.textureQuality, 'low');
  assert.ok(reduced.maxPixels <= 1.2);
  assert.equal(nextMemoryStep(0, 1100, 1024), 1);
  assert.equal(nextMemoryStep(1, 700, 1024), 0);
  assert.equal(nextMemoryStep(1, 900, 1024), 1);
});

test('les dictionnaires couvrent les mêmes textes et conservent les variables', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const files = readdirSync('src/locales');
  const dictionaries = files.map(file => JSON.parse(readFileSync(`src/locales/${file}`, 'utf8')));
  const keys = Object.keys(dictionaries[0]).sort();
  for (const dictionary of dictionaries) {
    assert.deepEqual(Object.keys(dictionary).sort(), keys);
    for (const [source, text] of Object.entries(dictionary)) {
      const vars = value => (value.match(/\{\w+\}/g) || []).sort().join();
      assert.equal(vars(text), vars(source), `${source} → ${text}`);
    }
  }
});

test('la langue suit le réglage puis celle du système', async () => {
  const { resolveLanguage, setLanguage, registerLanguage, t } = await import('../src/i18n.js');
  const { readFileSync } = await import('node:fs');
  registerLanguage('en', JSON.parse(readFileSync('src/locales/en.json', 'utf8')));
  assert.equal(resolveLanguage('de'), 'de');
  assert.equal(resolveLanguage('auto', ['ja-JP', 'en']), 'ja');
  assert.equal(resolveLanguage('auto', ['ko-KR']), 'en');
  setLanguage('en');
  assert.equal(t('{n} écrans', { n: 3 }), '3 displays');
  setLanguage('fr');
  assert.equal(t('{n} écrans', { n: 3 }), '3 écrans');
});
