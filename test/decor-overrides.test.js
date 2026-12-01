import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, validateSettings, sanitizeDecorOverrides, DECOR_OVERRIDE_LIMIT } from '../src/settings.js';
import { resolveDecorSettings, decorParams } from '../src/decor-models.js';
import { COMPONENT_FAMILIES } from '../src/component-models.js';
import { capturePreset, applyPreset, importPreset, exportPreset } from '../src/presets.js';

const withOverrides = decorOverrides => validateSettings({ ...defaults, decorOverrides });

test('decorOverrides vaut {} par défaut et se valide', () => {
  assert.deepEqual(defaults.decorOverrides, {});
  assert.deepEqual(validateSettings({}).decorOverrides, {});
  assert.deepEqual(withOverrides({ wallModel: { tint: '#4A6FA5' } }).decorOverrides, { wallModel: { tint: '#4a6fa5' } });
});

test('valeurs hors bornes, de mauvais type ou inconnues sont rejetées', () => {
  const kept = sanitizeDecorOverrides({
    wallModel: { scale: 99, gloss: 1, tint: 'bleu', mortarTint: '#abc', accentTint: '#123456', unknown: 1 },
    floorModel: { scale: '1.2', gloss: NaN },
    nope: { tint: '#ffffff' },
    giftModel: { paperStyle: 'inconnu' }
  });
  assert.deepEqual(kept, { wallModel: { gloss: 1, accentTint: '#123456' } });
});

test('valeurs bornées : nombres inclus, entiers exigés, bool et enum vérifiés', () => {
  assert.equal(COMPONENT_FAMILIES.floorModel.params.scale.min, .4);
  assert.deepEqual(sanitizeDecorOverrides({ floorModel: { scale: .4 } }), { floorModel: { scale: .4 } });
  assert.deepEqual(sanitizeDecorOverrides({ floorModel: { scale: .39 } }), {});
  const enumParam = Object.entries(COMPONENT_FAMILIES.giftModel.params).find(([, rule]) => rule.type === 'enum');
  const [key, rule] = enumParam;
  const [value] = Object.keys(rule.values);
  assert.deepEqual(sanitizeDecorOverrides({ giftModel: { [key]: value } }), { giftModel: { [key]: value } });
  assert.deepEqual(sanitizeDecorOverrides({ giftModel: { [key]: 'zz-absent' } }), {});
  const intParam = Object.entries(COMPONENT_FAMILIES.candleModel.params).find(([, rule]) => rule.integer);
  if (intParam) {
    const [ikey, irule] = intParam;
    assert.deepEqual(sanitizeDecorOverrides({ candleModel: { [ikey]: 1.5 } }), {});
    assert.deepEqual(sanitizeDecorOverrides({ candleModel: { [ikey]: irule.max + 1 } }), {});
  }
});

test('familles inconnues et entrées non objets ignorées', () => {
  assert.deepEqual(sanitizeDecorOverrides({ inconnue: { tint: '#ffffff' }, wallModel: 'x', floorModel: null }), {});
  assert.deepEqual(sanitizeDecorOverrides(['x']), {});
  assert.deepEqual(sanitizeDecorOverrides(null), {});
});

test('au plus 40 réglages retenus', () => {
  const all = {};
  for (const [family, spec] of Object.entries(COMPONENT_FAMILIES)) {
    all[family] = {};
    for (const [key, rule] of Object.entries(spec.params)) {
      if (rule.type === 'number') all[family][key] = rule.min;
      else if (rule.type === 'bool') all[family][key] = true;
      else if (rule.type === 'enum') all[family][key] = Object.keys(rule.values)[0];
      else all[family][key] = '#010203';
    }
  }
  const total = Object.values(all).reduce((sum, params) => sum + Object.keys(params).length, 0);
  assert.ok(total > DECOR_OVERRIDE_LIMIT);
  const kept = Object.values(sanitizeDecorOverrides(all)).reduce((sum, params) => sum + Object.keys(params).length, 0);
  assert.equal(kept, DECOR_OVERRIDE_LIMIT);
});

test('resolveDecorSettings fusionne les surcharges par-dessus le modèle choisi', () => {
  const settings = withOverrides({ wallModel: { tint: '#4a6fa5', scale: 2 } });
  const resolved = resolveDecorSettings(settings);
  assert.equal(decorParams(resolved, 'wallModel').tint, '#4a6fa5');
  assert.equal(decorParams(resolved, 'wallModel').scale, 2);
  assert.equal(decorParams(resolved, 'wallModel').gloss, COMPONENT_FAMILIES.wallModel.params.gloss.default);
  assert.equal(decorParams(resolved, 'floorModel').tint, COMPONENT_FAMILIES.floorModel.params.tint.default);
});

test('les surcharges changent à chaud sur des réglages déjà résolus', () => {
  const first = resolveDecorSettings(withOverrides({ wallModel: { tint: '#4a6fa5' } }));
  const second = resolveDecorSettings({ ...first, decorOverrides: { wallModel: { tint: '#ff0000' } } });
  assert.equal(second.decorParams.wallModel.tint, '#ff0000');
  const reset = resolveDecorSettings({ ...second, decorOverrides: {} });
  assert.equal(reset.decorParams.wallModel.tint, COMPONENT_FAMILIES.wallModel.params.tint.default);
  assert.equal(first.decorParams.wallModel.tint, '#4a6fa5', 'la résolution précédente n’est pas modifiée');
});

test('les préréglages emportent les surcharges, à la capture comme à l’import', () => {
  const settings = withOverrides({ wallModel: { tint: '#4a6fa5' } });
  const preset = capturePreset('Bleu', settings);
  assert.deepEqual(preset.values.decorOverrides, { wallModel: { tint: '#4a6fa5' } });
  const applied = applyPreset(withOverrides({}), preset);
  assert.deepEqual(applied.decorOverrides, { wallModel: { tint: '#4a6fa5' } });
  const imported = importPreset(exportPreset(preset));
  assert.deepEqual(imported.values.decorOverrides, { wallModel: { tint: '#4a6fa5' } });
  const tampered = importPreset(JSON.stringify({ format: 'winterlight-preset', version: 1, preset: { name: 'x', values: { decorOverrides: { wallModel: { tint: 'nope' } } } } }));
  assert.deepEqual(tampered.values.decorOverrides, {});
});
