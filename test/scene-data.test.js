import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SceneDataError, applyOverlayToDescriptors, createSceneData, defaultCatalog, isBaseId, overlayKey, removeVariant,
  serializeSceneData, uniqueId, upsertVariant, validModelPath, validateSceneData
} from '../src/scene-data.js';

const scene = (extra = {}) => ({ format: 1, id: 'mon-fond', base: 'empty', label: { fr: 'Mon fond' }, ...extra });

test('une scène minimale est normalisée avec ses valeurs par défaut', () => {
  const data = validateSceneData(scene({ elements: [{ id: 'sapin', type: 'tree' }] }));
  assert.equal(data.camera, null);
  assert.deepEqual(data.remove, []);
  const [tree] = data.elements;
  assert.deepEqual(tree.position, [0, 0, 0]);
  assert.deepEqual(tree.scale, [1, 1, 1]);
  assert.equal(tree.params.model, 'nordmann');
  assert.equal(tree.params.lights, true);
});

test('les paramètres sont bornés et les erreurs listées ensemble', () => {
  const data = validateSceneData(scene({ elements: [{ id: 'grand', type: 'tree', params: { height: 99, bulbs: 12.6 } }] }));
  assert.equal(data.elements[0].params.height, 8);
  assert.equal(data.elements[0].params.bulbs, 20);
  assert.throws(() => validateSceneData(scene({ format: 2, elements: [
    { id: 'a', type: 'dragon' }, { id: 'B!', type: 'gift' }, { id: 'c', type: 'gift', position: [1, 2] },
    { id: 'd', type: 'gift', params: { couleur: 'rouge' } }, { id: 'e', type: 'light', params: { color: 'red' } }
  ] })), error => {
    assert.ok(error instanceof SceneDataError);
    assert.equal(error.errors.length, 6);
    assert.match(error.message, /type inconnu « dragon »/);
    assert.match(error.message, /paramètre inconnu « couleur »/);
    return true;
  });
});

test('les ids en double, les échelles nulles et les modèles hors de content/models sont refusés', () => {
  assert.throws(() => validateSceneData(scene({ elements: [{ id: 'a', type: 'gift' }, { id: 'a', type: 'candle' }] })), /en double/);
  assert.throws(() => validateSceneData(scene({ elements: [{ id: 'a', type: 'gift', scale: [1, 0, 1] }] })), /échelle nulle/);
  for (const model of ['../secret.glb', 'content/models/../../x.glb', 'content/models/x.obj', '/etc/passwd', 'content/models/sub/x.glb']) {
    assert.equal(validModelPath(model), false, model);
    assert.throws(() => validateSceneData(scene({ elements: [{ id: 'm', type: 'model', model }] })), /modèle/);
  }
  assert.ok(validModelPath('content/models/lanterne.glb'));
});

test('surcharger une scène existante impose sa base ; un nouveau fond exige un nom', () => {
  assert.ok(isBaseId('fireplace'));
  assert.ok(isBaseId('photo-15'));
  assert.equal(isBaseId('photo-16'), false);
  assert.equal(isBaseId('photo-01'), false);
  assert.equal(isBaseId('photo'), false);
  assert.equal(validateSceneData({ format: 1, id: 'tree', base: 'tree' }).base, 'tree');
  assert.throws(() => validateSceneData({ format: 1, id: 'tree', base: 'empty' }), /doit avoir la base « tree »/);
  assert.equal(validateSceneData({ format: 1, id: 'photo-3', base: 'photo' }).id, 'photo-3');
  assert.throws(() => validateSceneData({ format: 1, id: 'nouveau', base: 'empty' }), /label\.fr est requis/);
  assert.throws(() => validateSceneData(scene({ base: 'photo' })), /base « photo » inconnue/);
  assert.throws(() => validateSceneData(scene({ id: 'photo' })), /réservé/);
  assert.throws(() => validateSceneData(scene(), { expectedId: 'autre' }), /nom de fichier/);
  assert.equal(overlayKey({ scene: 'photo', photoIndex: 4 }), 'photo-4');
  assert.equal(overlayKey({ scene: 'tree' }), 'tree');
});

test('les réglages de scène ne peuvent pas changer la scène elle-même', () => {
  const data = validateSceneData(scene({ settings: { scene: 'forest', photoIndex: 3, renderMode: 'realtime', skyMood: 'dusk' } }));
  assert.deepEqual(data.settings, { skyMood: 'dusk' });
});

test('l’écriture est stable, compacte et relisible', () => {
  const data = createSceneData({ id: 'veillee', base: 'empty', label: 'Veillée' });
  data.elements.push({ id: 'cadeau', type: 'gift', position: [1.5, 0, -2] });
  const text = serializeSceneData(data);
  assert.match(text, /"position": \[1\.5, 0, -2\]/);
  assert.equal(serializeSceneData(JSON.parse(text)), text);
  assert.deepEqual(validateSceneData(JSON.parse(text)), validateSceneData(data));
  assert.doesNotMatch(serializeSceneData(createSceneData({ id: 'tree' })), /label/);
});

test('une surcharge masque et déplace les objets de base sans toucher aux autres', () => {
  const base = [
    { name: 'tree-gifts', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    { name: 'rug', position: [0, 0, 1], rotation: [0, 0, 0], scale: [1, 1, 1] },
    { name: 'mantel', position: [2, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
  ];
  const result = applyOverlayToDescriptors(base, { remove: ['tree-gifts'], overrides: [{ target: 'rug', position: [1, 0, 1], rotation: [0, 45, 0] }] });
  assert.deepEqual(result.map(item => item.visible), [false, true, true]);
  assert.deepEqual(result[1].position, [1, 0, 1]);
  assert.deepEqual(result[1].rotation, [0, 45, 0]);
  assert.deepEqual(result[1].scale, [1, 1, 1]);
  assert.deepEqual(result[2], { ...base[2], visible: true });
});

test('ids uniques et catalogue de précalcul', () => {
  assert.equal(uniqueId('Sapin décoré', []), 'sapin-decore');
  assert.equal(uniqueId('Sapin décoré', ['sapin-decore', 'sapin-decore-2']), 'sapin-decore-3');
  const catalog = defaultCatalog();
  assert.equal(catalog.format, 1);
  assert.equal(catalog.size, '2560x1440');
  assert.ok(catalog.variants.some(item => item.id === 'photo-15' && item.settings.photoIndex === 15));
  const added = upsertVariant(catalog, { id: 'veillee', label: 'Veillée' });
  assert.equal(added.variants.at(-1).scene, 'veillee');
  assert.equal(upsertVariant(added, { id: 'veillee', label: 'Autre' }).variants.filter(item => item.id === 'veillee').length, 1);
  assert.equal(removeVariant(added, 'veillee').variants.length, catalog.variants.length);
  assert.throws(() => upsertVariant({}, { id: 'x' }), /Catalogue/);
});
