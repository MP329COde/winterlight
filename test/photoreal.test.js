import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, looks, profiles, validateSettings, importSettings, exportSettings, interiorModels } from '../src/settings.js';
import { buildPbr, generators, tileNoise, fbm, textureCacheBytes, TextureLibrary, CACHE_LIMIT, coverageScale } from '../src/textures.js';
import * as THREE from 'three';
import { coniferCards } from '../src/conifer.js';
import { createDecoratedTree } from '../src/christmas-tree.js';
import { createFireplaceScene } from '../src/fireplace-scene.js';
import { decorModels } from '../src/decor-models.js';
import { Scene, Texture } from 'three';

test('les choix de décor survivent aux sauvegardes ; les anciennes gardent les modèles par défaut', () => {
  const choices = { hearthModel: 'none', treeModel: 'none', basketModel: 'iron', seatModel: 'bench', ridgeModel: 'foothills', auroraModel: 'arc' };
  const restored = importSettings(exportSettings({ ...defaults, ...choices }));
  for (const [k,v] of Object.entries(choices)) assert.equal(restored[k], v);
  for (const key of Object.keys(decorModels)) {
    assert.equal(validateSettings({})[key], defaults[key]);
    assert.equal(validateSettings({ [key]: 'inconnu' })[key], defaults[key]);
  }
});

test('retirer la cheminée enlève les accessoires du manteau, mais ni les cadeaux ni la réserve de bois', () => {
  const atlas = new Texture();
  const textures = { hearths: () => atlas, pbr: () => ({ map: null }), needles: () => null, conifers: () => null, moon: () => null };
  const scene = new Scene();
  const room = createFireplaceScene(scene, { settings: defaults, quality: 'low', textures });
  const visible = () => { const items = []; scene.traverseVisible(o => items.push(o)); return items; };
  room.applyDecor({ ...defaults, hearthModel: 'iron', candleModel: 'votives', basketModel: 'iron', giftModel: 'hatbox' });
  assert.ok(visible().includes(room.roomDetails.candleLights[0]));
  assert.ok(visible().some(m => m.name === 'hearth-facing'));
  room.applyDecor({ ...defaults, hearthModel: 'none', basketModel: 'iron', giftModel: 'hatbox' });
  const items = visible();
  assert.ok(items.some(m => m.name === 'iron'));
  assert.ok(items.some(m => m.name === 'hatbox'));
  assert.ok(!items.includes(room.fire) && !items.includes(room.fireLight) && !items.includes(room.roomDetails.candleLights[0]));
  assert.ok(!items.some(m => m.name === 'hearth-facing'));
  room.applyDecor({ ...defaults, garlandModel: 'none', logModel: 'none' });
  assert.ok(visible().includes(room.fire));
  assert.ok(!visible().includes(room.burningLogs.root) && !visible().includes(room.roomDetails.garland));
  room.dispose();
});

test('les réglages photoréalistes ont des valeurs par défaut valides et sont bornés', () => {
  const v = validateSettings({});
  assert.equal(v.toneMapping, 'agx');
  assert.equal(v.look, 'natural');
  assert.equal(validateSettings({ exposure: 99 }).exposure, 2.5);
  assert.equal(validateSettings({ exposure: -1 }).exposure, .3);
  assert.equal(validateSettings({ toneMapping: 'reinhard' }).toneMapping, 'agx');
  assert.equal(validateSettings({ ornamentPalette: 'rose' }).ornamentPalette, 'rose');
  assert.equal(validateSettings({ antialias: 'taa' }).antialias, defaults.antialias);
  assert.equal(validateSettings({ bloom: 'yes' }).bloom, defaults.bloom);
  assert.equal(validateSettings({ grain: Number.NaN }).grain, defaults.grain);
});

test('les ambiances et profils ne contiennent que des valeurs acceptées', () => {
  for (const [name, look] of Object.entries(looks)) {
    assert.deepEqual(validateSettings({ ...defaults, ...look }), { ...validateSettings(defaults), ...look }, name);
  }
  for (const [name, profile] of Object.entries(profiles)) {
    assert.deepEqual(validateSettings({ ...defaults, ...profile }), { ...validateSettings(defaults), ...profile }, name);
  }
  assert.equal(profiles.economy.bloom, false);
  assert.equal(profiles.economy.ao, false);
  assert.equal(profiles.ultra.antialias, 'msaa');
});

test('une ancienne sauvegarde sans réglages photoréalistes reste importable', () => {
  const old = JSON.stringify({ format: 'winterlight-settings', version: 1, settings: { version: 1, scene: 'night', fps: 24 } });
  const restored = importSettings(old);
  assert.equal(restored.scene, 'night');
  assert.equal(restored.exposure, defaults.exposure);
  assert.equal(restored.treeModel, 'nordmann');
  assert.equal(restored.landscapeTrees, true);
  const roundTrip = importSettings(exportSettings({ ...defaults, look: 'vintage', ...looks.vintage }));
  assert.equal(roundTrip.look, 'vintage');
  assert.equal(roundTrip.grain, looks.vintage.grain);
});

test('le choix de silhouette et la présence du paysage se sauvegardent indépendamment', () => {
  for (const treeModel of ['none', ...interiorModels.map(m => m.id)]) {
    const restored = importSettings(exportSettings({ ...defaults, treeModel, landscapeTrees: false, treeGifts: true }));
    assert.equal(restored.treeModel, treeModel);
    assert.equal(restored.landscapeTrees, false);
    assert.equal(restored.treeGifts, true);
  }
  assert.equal(validateSettings({ treeModel: 'inconnu' }).treeModel, defaults.treeModel);
});

test('un intérieur vide peut recevoir puis retirer un sapin sans laisser ses lumières ou son étoile', () => {
  const textures = { pbr: () => ({}), needles: () => null, conifers: () => null };
  const tree = createDecoratedTree({ modelName: 'none', textures });
  assert.equal(tree.root.visible, false);
  assert.equal(tree.branchCount, 0);
  const settings = { ...defaults, treeQuality: 'low', treeModel: interiorModels[1].id, treeOrnaments: false };
  tree.apply(settings);
  assert.ok(tree.branchCount > 0);
  const visible = [];
  tree.root.traverseVisible(o => visible.push(o));
  assert.ok(visible.includes(tree.lights));
  assert.ok(!visible.includes(tree.star));
  tree.apply({ ...settings, treeModel: 'none' });
  tree.root.traverseVisible(() => assert.fail('Le sapin masqué contient un élément encore visible.'));
});

test('le bruit procédural est déterministe et raccordable', () => {
  assert.equal(tileNoise(1.3, 2.7, [8, 8], 4), tileNoise(1.3, 2.7, [8, 8], 4));
  assert.ok(Math.abs(tileNoise(.25, .5, [8, 8]) - tileNoise(8.25, .5, [8, 8])) < 1e-12);
  assert.ok(Math.abs(fbm(0, .3, [4, 4]) - fbm(4, .3, [4, 4])) < 1e-9);
});

test('les textures PBR produisent albédo, normales et rugosité cohérents', () => {
  for (const kind of Object.keys(generators)) {
    const data = generators[kind](32, {});
    assert.equal(data.albedo.length, 32*32*4, kind);
    assert.equal(data.normal.length, 32*32*4, kind);
    // Normales orientées vers l'extérieur (composante z positive).
    for (let i = 0; i < data.normal.length; i += 4) assert.ok(data.normal[i+2] >= 127, kind);
    const distinct = new Set(Array.from(data.albedo.filter((_, i) => i % 4 === 0))).size;
    assert.ok(distinct > 4, `${kind} doit présenter des variations`);
  }
  const flat = buildPbr(8, () => [.5, .5, .5, 0, .5]);
  assert.ok(flat.normal.every((v, i) => i % 4 !== 2 || v === 255));
});

test('la bibliothèque de textures libère ses textures et le cache reste borné', () => {
  const library = new TextureLibrary('low');
  const set = library.pbr('plaster', {}, [3, 2]);
  assert.equal(set.map.repeat.x, 3);
  let disposed = 0;
  Object.values(set).forEach(texture => texture.addEventListener('dispose', () => disposed++));
  library.dispose();
  assert.equal(disposed, 3);
  for (let seed = 0; seed < 50; seed++) new TextureLibrary('medium').pbr('plaster', { seed });
  assert.ok(textureCacheBytes() <= CACHE_LIMIT);
});

test('les matières reçoivent un détail de surface hors qualité basse', () => {
  const low = new TextureLibrary('low').pbr('stone');
  assert.equal(low.onBeforeCompile, undefined);
  const medium = new TextureLibrary('medium').pbr('stone', {}, [2, 3]);
  assert.equal(typeof medium.onBeforeCompile, 'function');
  assert.equal(medium.customProgramCacheKey(), 'wl-surface-detail');
  // Les crochets sont recopiés dans le matériau ; seules les textures portent la répétition.
  const material = new THREE.MeshStandardMaterial({ ...medium });
  assert.equal(material.onBeforeCompile, medium.onBeforeCompile);
  assert.equal(material.map.repeat.y, 3);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  material.onBeforeCompile(shader);
  assert.ok(shader.uniforms.wlDetail);
  assert.match(shader.fragmentShader, /wlSample\( map, vMapUv \)/);
  assert.doesNotMatch(shader.fragmentShader, /#include <map_fragment>/);
});

test('les mipmaps des aiguilles conservent leur couverture alpha', () => {
  const alpha = new Uint8ClampedArray(400);
  for (let i = 3; i < alpha.length; i += 4) alpha[i] = i < 200 ? 60 : 0;
  // Moitié des pixels à 60/255 : il faut les remonter au-dessus du seuil pour couvrir 50 %.
  const scale = coverageScale(alpha, 92, .5);
  assert.ok(60 * scale >= 92 && scale < 2);
});

test('les cartes de conifère restent dans l’enveloppe de l’arbre', () => {
  const cards = coniferCards({ cards: 200, height: 3.6, radius: 1.05, seed: 3 });
  assert.equal(cards.length, 200);
  for (const m of cards) {
    const e = m.elements;
    assert.ok(e[13] > .4 && e[13] < 3.6);
    assert.ok(Math.hypot(e[12], e[14]) < 1e-9);
  }
});
