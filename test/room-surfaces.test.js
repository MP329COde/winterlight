import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_DECOR_MODELS, READ_BY_BUILDERS, COMPONENT_FAMILIES, builtinBases, defaultParams, mergeComponentPresets, resolveComponent, validateComponentModel, validateParam } from '../src/component-models.js';
import { generators } from '../src/textures.js';
import { SURFACE_TILE, surfaceOptions } from '../src/christmas-tree-scene.js';
import { defaults, validateSettings } from '../src/settings.js';

const NEW_WALLS = ['damask', 'woodpanel', 'roughcast', 'faience', 'burntwood', 'embossed'];
const NEW_FLOORS = ['paintedboards', 'mosaic', 'pebble', 'boucle'];

test('les nouveaux murs et sols existent comme générateurs, avec une taille de motif', () => {
  for (const id of [...NEW_WALLS, ...NEW_FLOORS, 'brickwall', 'stonewall']) {
    assert.equal(typeof generators[id], 'function', id);
    assert.ok(SURFACE_TILE[id] > 0, `taille de motif manquante : ${id}`);
  }
  // Chaque choix de mur ou de sol (hors « classic », qui garde la texture d'origine) a un générateur.
  for (const family of ['wallModel', 'floorModel']) {
    for (const id of builtinBases(family).filter(id => id !== 'classic')) {
      assert.equal(typeof generators[id], 'function', `${family} : ${id}`);
    }
  }
  assert.ok(NEW_WALLS.every(id => BUILTIN_DECOR_MODELS.wallModel.choices[id]));
  assert.ok(NEW_FLOORS.every(id => BUILTIN_DECOR_MODELS.floorModel.choices[id]));
});

test('chaque générateur des nouveaux styles produit une texture complète et tuilable', () => {
  for (const id of [...NEW_WALLS, ...NEW_FLOORS]) {
    const data = generators[id](32, {});
    assert.equal(data.albedo.length, 32 * 32 * 4, id);
    assert.equal(data.normal.length, 32 * 32 * 4, id);
    assert.ok(data.albedo.every(v => Number.isFinite(v)), id);
    const distinct = new Set(Array.from(data.albedo.filter((_, i) => i % 4 === 0))).size;
    assert.ok(distinct > 4, `${id} doit présenter des variations`);
  }
});

test('la plinthe a quatre choix, « simple » en premier (défaut, rendu d’origine) et « sans plinthe » en dernier', () => {
  const choices = Object.keys(BUILTIN_DECOR_MODELS.baseboardModel.choices);
  assert.deepEqual(choices, ['simple', 'moulded', 'tall', 'none']);
  assert.equal(defaults.baseboardModel, 'simple');
  assert.equal(validateSettings({ baseboardModel: 'inconnu' }).baseboardModel, 'simple');
  assert.equal(validateSettings({ baseboardModel: 'tall' }).baseboardModel, 'tall');
  assert.deepEqual(COMPONENT_FAMILIES.baseboardModel.scenes, ['fireplace', 'tree']);
});

test('paramètres de plinthe et de joints : valeurs neutres et validation', () => {
  assert.deepEqual(defaultParams('baseboardModel'), { height: 1, tint: '#ffffff', gloss: 1 });
  assert.deepEqual(defaultParams('wallModel'), { tint: '#ffffff', scale: 1, gloss: 1, wear: 0, mortarTint: '#ffffff', accentTint: '#ffffff' });
  assert.ok(validateParam(COMPONENT_FAMILIES.baseboardModel.params.height, 2.5));
  assert.ok(!validateParam(COMPONENT_FAMILIES.baseboardModel.params.height, 3));
  assert.ok(validateParam(COMPONENT_FAMILIES.wallModel.params.mortarTint, '#8A6A4A'));
  assert.ok(!validateParam(COMPONENT_FAMILIES.wallModel.params.accentTint, 'rouge'));
  const data = validateComponentModel('baseboardModel', {
    id: 'plinthe-chene', name: { fr: 'Plinthe en chêne' }, base: 'moulded', params: { height: 1.5, tint: '#AABBCC', gloss: .4 }
  });
  assert.deepEqual(data.params, { height: 1.5, tint: '#aabbcc', gloss: .4 });
  const merged = mergeComponentPresets([['baseboardModel', 'plinthe-chene', { id: 'plinthe-chene', name: { fr: 'Plinthe en chêne' }, base: 'moulded', params: { height: 1.5 } }]]);
  assert.equal(resolveComponent('baseboardModel', 'plinthe-chene', merged).base, 'moulded');
});

test('les paramètres lus par le rendu existent dans le schéma', () => {
  for (const [family, keys] of Object.entries(READ_BY_BUILDERS)) {
    for (const key of keys) assert.ok(COMPONENT_FAMILIES[family].params[key], `${family}.${key}`);
  }
  assert.deepEqual(READ_BY_BUILDERS.baseboardModel, ['height', 'tint', 'gloss']);
  assert.ok(READ_BY_BUILDERS.wallModel.includes('mortarTint') && READ_BY_BUILDERS.wallModel.includes('accentTint'));
});

test('surfaceOptions ne transmet un joint ou une encre qu’aux styles qui les lisent', () => {
  assert.deepEqual(surfaceOptions('brickwall', {}), {});
  assert.deepEqual(surfaceOptions('brickwall', { mortarTint: '#ffffff' }), {});
  assert.deepEqual(surfaceOptions('brickwall', { mortarTint: '#ffffff', accentTint: '#ffffff' }), {});
  const brick = surfaceOptions('brickwall', { mortarTint: '#ff0000' });
  assert.deepEqual(brick.mortar.map(v => Math.round(v * 1000) / 1000), [1, 0, 0]);
  assert.equal(brick.ink, undefined);
  assert.deepEqual(Object.keys(surfaceOptions('faience', { mortarTint: '#808080' })), ['mortar']);
  assert.deepEqual(Object.keys(surfaceOptions('damask', { accentTint: '#0000ff' })), ['ink']);
  assert.deepEqual(Object.keys(surfaceOptions('stripes', { accentTint: '#0000ff' })), ['stripe']);
  assert.deepEqual(surfaceOptions('velvet', { mortarTint: '#000000', accentTint: '#000000' }), {});
});

test('la teinte du mur reste un multiplicateur libre pour tous les styles', () => {
  for (const id of builtinBases('wallModel')) {
    const schema = COMPONENT_FAMILIES.wallModel.params.tint;
    assert.ok(validateParam(schema, '#7fa6c9'), id);
  }
});
