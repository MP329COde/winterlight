import test from 'node:test';
import assert from 'node:assert/strict';
import { pauseReasons, wallpaperSettings, nextMemoryStep, createMemoryGovernor, MEMORY_MIN_GAP_MS } from '../src/host-rules.js';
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

test('le palier mémoire ne oscille pas : dépassement soutenu, descente lente, verrou anti-boucle', () => {
  const g = createMemoryGovernor();
  let t = 0;
  const tick = mb => g.observe(mb, 2048, t += 15000);
  // Un pic isolé ne change rien.
  assert.equal(tick(2600), 0); assert.equal(tick(1500), 0);
  // Dépassement soutenu (3 mesures) : un palier.
  tick(2600); tick(2600); assert.equal(tick(2600), 1);
  // Pas de nouveau changement avant une minute, même si ça dépasse encore.
  assert.equal(tick(2600), 1);
  // Mémoire basse longtemps : redescente d'un palier seulement.
  for (let i = 0; i < 20; i++) tick(900);
  assert.equal(g.step, 0);
  // Remontée juste après la descente : verrouillé au palier haut, plus de va-et-vient.
  for (let i = 0; i < 6; i++) tick(2600);
  assert.equal(g.step, 1); assert.equal(g.locked, true);
  for (let i = 0; i < 40; i++) tick(500);
  assert.equal(g.step, 1);
  assert.ok(MEMORY_MIN_GAP_MS >= 60000);
});

test('le budget mémoire par défaut tient compte de WebView2 et migre l’ancien réglage', async () => {
  const { loadSettings, defaults: d } = await import('../src/settings.js');
  assert.ok(d.memoryLimit >= 2048);
  const store = value => ({ getItem: () => value });
  assert.equal(loadSettings(store(JSON.stringify({ memoryLimit: 1024 }))).memoryLimit, 2048);
  assert.equal(loadSettings(store(JSON.stringify({ memoryLimit: 1536, memoryMigrated: true }))).memoryLimit, 1536);
  assert.equal(loadSettings(store(JSON.stringify({ memoryLimit: 1024, memoryMigrated: true }))).memoryLimit, 1024);
});
