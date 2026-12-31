import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_CHOICES, MAX_PRESETS, PRESETS_KEY, SCENE_FIELDS, cameraChoiceOf, cameraForChoice, cleanParams, coerceParam, createHistory,
  createPresetStore, defaultParams, describeParams, duplicateElement, elementFromPreset, friendlyErrors, isDefaultParams,
  scatterElements, seededRandom, DRAFT_KEY, MOODS, createDraftStore, matchesQuery, moodOf, previewInterval, randomizeParams, readPrefs,
  sanitizePrefs, writePrefs
} from '../src/creator-logic.js';
import { ELEMENT_TYPES, SceneDataError, validateSceneData } from '../src/scene-data.js';

const memory = () => { const data = new Map(); return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), data }; };
const scene = elements => ({ format: 1, id: 'ma-creation', base: 'empty', label: { fr: 'Ma création' }, elements });
const element = (extra = {}) => ({ id: 'cadeau', type: 'gift', name: 'Cadeau', position: [1, 0, 2], rotation: [0, 0, 0], scale: [1, 1, 1], params: defaultParams('gift'), ...extra });

test('historique : annuler, rétablir, et un nouveau changement efface le futur', () => {
  const h = createHistory();
  h.record({ n: 1 }); h.record({ n: 2 });
  assert.equal(h.canUndo, true); assert.equal(h.canRedo, false);
  assert.deepEqual(h.undo({ n: 3 }), { n: 2 });
  assert.deepEqual(h.undo({ n: 2 }), { n: 1 });
  assert.equal(h.undo({ n: 1 }), null);
  assert.deepEqual(h.redo({ n: 1 }), { n: 2 });
  h.record({ n: 9 });
  assert.equal(h.canRedo, false);
});

test('historique : borné, et les gestes de même clé comptent pour un seul pas', () => {
  const h = createHistory(3);
  for (let i = 0; i < 10; i++) h.record({ i });
  assert.equal(h.size, 3);
  assert.deepEqual(h.undo({}), { i: 9 });
  const g = createHistory();
  assert.equal(g.record({ v: 0 }, 'x:1'), true);
  assert.equal(g.record({ v: 1 }, 'x:1'), false);
  assert.equal(g.record({ v: 2 }, 'x:1'), false);
  assert.equal(g.size, 1);
  g.breakGesture();
  assert.equal(g.record({ v: 3 }, 'x:1'), true);
  assert.equal(g.size, 2);
});

test('historique : les instantanés sont indépendants de l’objet modifié ensuite', () => {
  const h = createHistory(), state = { list: [1] };
  h.record(state); state.list.push(2);
  assert.deepEqual(h.undo(state), { list: [1] });
});

test('chaque type d’élément se décrit en champs bornés avec libellé', () => {
  for (const type of Object.keys(ELEMENT_TYPES)) {
    const fields = describeParams(type);
    assert.equal(fields.length, Object.values(ELEMENT_TYPES[type].params).filter(rule => !['path', 'strokes'].includes(rule.type)).length);
    for (const field of fields) {
      assert.ok(field.label, `${type}.${field.key}`);
      assert.ok(['number', 'bool', 'enum', 'color', 'set', 'colors'].includes(field.kind), `${type}.${field.key} ${field.kind}`);
      if (field.kind === 'number') assert.ok(field.min < field.max && field.step > 0);
      if (field.kind === 'enum' || field.kind === 'set') assert.ok(field.options.length > 0);
    }
  }
  const [model, , palette] = describeParams('tree', { valueLabels: { classic: 'Classique' }, treeModels: [{ id: 'nordmann', label: 'Nordmann' }, { id: 'epicea', label: 'Épicéa' }] });
  assert.equal(model.kind, 'enum'); assert.deepEqual(model.options.map(o => o.value), ['nordmann', 'epicea']);
  assert.equal(palette.options[0].label, 'Classique');
  const bulbs = describeParams('tree').find(field => field.key === 'bulbs');
  assert.equal(bulbs.integer, true); assert.equal(bulbs.min, 20);
  assert.equal(describeParams('inconnu').length, 0);
});

test('coerceParam borne les nombres et refuse les valeurs hors liste', () => {
  const [, height] = describeParams('tree');
  assert.equal(coerceParam(height, '99'), height.max);
  assert.equal(coerceParam(height, -4), height.min);
  assert.equal(coerceParam(height, ''), undefined);
  assert.equal(coerceParam(height, 'abc'), undefined);
  const bulbs = describeParams('tree').find(f => f.key === 'bulbs');
  assert.equal(coerceParam(bulbs, '100.6'), 101);
  const palette = describeParams('tree').find(f => f.key === 'palette');
  assert.equal(coerceParam(palette, 'nordic'), 'nordic'); assert.equal(coerceParam(palette, 'zzz'), undefined);
  const wax = describeParams('candle').find(f => f.key === 'wax');
  assert.equal(coerceParam(wax, '#ABCDEF'), '#abcdef'); assert.equal(coerceParam(wax, 'rouge'), undefined);
  assert.equal(coerceParam(describeParams('candle').find(f => f.key === 'lit'), true), true);
});

test('cleanParams et réinitialisation reviennent aux valeurs par défaut du type', () => {
  const dirty = cleanParams('candle', { height: 50, lit: 'oui', wax: '#112233', inconnu: 1 });
  assert.equal(dirty.height, ELEMENT_TYPES.candle.params.height.max);
  assert.equal(dirty.lit, true);
  assert.equal(dirty.wax, '#112233');
  assert.ok(!('inconnu' in dirty));
  assert.equal(isDefaultParams('candle', defaultParams('candle')), true);
  assert.equal(isDefaultParams('candle', dirty), false);
  assert.equal(cleanParams('tree', { model: 'epicea' }).model, 'epicea');
});

test('les paramètres nettoyés passent la validation de scène', () => {
  for (const type of Object.keys(ELEMENT_TYPES).filter(type => type !== 'model')) {
    const data = validateSceneData(scene([{ id: 'x', type, params: cleanParams(type, { height: 99, size: -1 }) }]));
    assert.equal(data.elements.length, 1);
  }
});

test('dupliquer : nouvel identifiant, nom explicite, léger décalage', () => {
  const copy = duplicateElement(element(), ['cadeau']);
  assert.equal(copy.id, 'cadeau-2'); assert.equal(copy.name, 'Cadeau (copie)');
  assert.notDeepEqual(copy.position, [1, 0, 2]);
  copy.params.width = 1; assert.notEqual(element().params.width, 1);
  validateSceneData(scene([element(), copy]));
});

test('disperser : déterministe, dans le rectangle, identifiants uniques, plafonné', () => {
  const base = element({ position: [2, 0, -1] });
  const a = scatterElements(base, { count: 8, width: 4, depth: 2, seed: 7, takenIds: ['cadeau'] });
  const b = scatterElements(base, { count: 8, width: 4, depth: 2, seed: 7, takenIds: ['cadeau'] });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, scatterElements(base, { count: 8, width: 4, depth: 2, seed: 8, takenIds: ['cadeau'] }));
  assert.equal(a.length, 8);
  assert.equal(new Set(a.map(e => e.id)).size, 8);
  for (const e of a) {
    assert.ok(Math.abs(e.position[0] - 2) <= 2.01 && Math.abs(e.position[2] + 1) <= 1.01);
    assert.ok(e.scale[0] > .7 && e.scale[0] < 1.3);
  }
  validateSceneData(scene([base, ...a]));
  assert.equal(scatterElements(base, { count: 500, takenIds: [] }).length, 100);
  assert.equal(scatterElements(base, { count: 10, takenIds: Array.from({ length: 148 }, (_, i) => `e${i}`) }).length, 2);
  const drift = scatterElements({ ...element(), type: 'snowdrift', params: defaultParams('snowdrift') }, { count: 3 });
  assert.ok(drift.every(e => Number.isInteger(e.params.seed)));
  const r = seededRandom(1); assert.ok([r(), r(), r()].every(v => v >= 0 && v < 1));
});

test('modèles : enregistrer, relire, remplacer, renommer, supprimer', () => {
  const storage = memory(), store = createPresetStore(storage);
  assert.deepEqual(store.list(), []);
  const saved = store.save({ name: 'Sapin nordique', type: 'tree', params: { ...defaultParams('tree'), palette: 'nordic', height: 3 }, size: 1.2 });
  assert.equal(saved.id, 'sapin-nordique');
  assert.ok(storage.data.has(PRESETS_KEY));
  assert.equal(PRESETS_KEY, 'winterlight.creator.presets.v1');
  assert.equal(createPresetStore(storage).list()[0].params.palette, 'nordic');
  const again = store.save({ name: 'sapin NORDIQUE', type: 'tree', params: { palette: 'rose' } });
  assert.equal(again.id, saved.id); assert.equal(store.list().length, 1); assert.equal(store.get(saved.id).params.palette, 'rose');
  const second = store.save({ name: 'Sapin nordique', type: 'gift', params: {} });
  assert.equal(second.id, 'sapin-nordique-2');
  assert.equal(store.rename(second.id, '  Cadeau doré '), true);
  assert.equal(store.get(second.id).name, 'Cadeau doré');
  assert.equal(store.rename('absent', 'x'), false);
  assert.equal(store.remove(second.id), true); assert.equal(store.remove(second.id), false);
  assert.equal(store.list().length, 1);
});

test('modèles : données locales corrompues ignorées, plafond respecté', () => {
  const storage = memory();
  storage.setItem(PRESETS_KEY, '{pas du json');
  assert.deepEqual(createPresetStore(storage).list(), []);
  storage.setItem(PRESETS_KEY, JSON.stringify([{ id: 'ok', name: 'Bon', type: 'candle', params: { height: 999, evil: 1 }, size: 9 }, { id: 'X Y', name: 'a', type: 'candle' },
    { id: 'z', name: 'z', type: 'inconnu' }, null, 'texte']));
  const list = createPresetStore(storage).list();
  assert.equal(list.length, 1);
  assert.equal(list[0].params.height, ELEMENT_TYPES.candle.params.height.max); assert.ok(!('evil' in list[0].params)); assert.equal(list[0].size, 2.5);
  const store = createPresetStore(memory());
  for (let i = 0; i < MAX_PRESETS; i++) assert.ok(store.save({ name: `m${i}`, type: 'candle', params: {} }));
  assert.equal(store.save({ name: 'trop', type: 'candle', params: {} }), null);
  assert.equal(store.save({ name: '  ', type: 'candle', params: {} }), null);
  assert.deepEqual(createPresetStore(null).list(), []);
});

test('un modèle s’insère comme un élément valide dans n’importe quelle scène', () => {
  const store = createPresetStore(memory());
  const preset = store.save({ name: 'Bougie haute', type: 'candle', params: { height: .6, lit: false }, size: 1.5 });
  const inserted = elementFromPreset(preset, ['candle']);
  assert.equal(inserted.id, 'candle-2'); assert.equal(inserted.name, 'Bougie haute'); assert.deepEqual(inserted.scale, [1.5, 1.5, 1.5]);
  const data = validateSceneData(scene([inserted]));
  assert.equal(data.elements[0].params.lit, false);
});

test('réglages de scène : valeurs conformes à la validation, caméras valides', () => {
  const settings = {};
  for (const field of SCENE_FIELDS) settings[field.key] = field.default;
  assert.deepEqual(validateSceneData({ ...scene([]), settings }).settings, settings);
  for (const choice of CAMERA_CHOICES) {
    const data = validateSceneData({ ...scene([]), camera: choice.camera });
    assert.deepEqual(data.camera, choice.camera);
    assert.equal(cameraChoiceOf(choice.camera), choice.id);
    assert.deepEqual(cameraForChoice(choice.id), choice.camera);
  }
  assert.equal(cameraChoiceOf({ position: [1, 1, 1], target: [0, 0, 0], fov: 40 }), 'custom');
});

test('les erreurs de validation sont expliquées en français courant', () => {
  const els = [element(), element({ id: 'bougie', name: 'Ma bougie', type: 'candle' })];
  let error;
  try { validateSceneData(scene([{ ...els[0], scale: [0, 1, 1] }, { id: 'bougie', type: 'candle', params: { height: 'haut', foo: 1 } }])); } catch (e) { error = e; }
  assert.ok(error instanceof SceneDataError);
  const text = friendlyErrors(error.errors, els);
  assert.ok(text.some(line => /« Cadeau » a une taille nulle/.test(line)), text.join('|'));
  assert.ok(text.some(line => /« Ma bougie » a une valeur incorrecte pour « height »/.test(line)), text.join('|'));
  assert.ok(text.some(line => /réglage inconnu/.test(line)));
  assert.ok(text.every(line => !/éléments\[|params/.test(line)), text.join('|'));
  assert.deepEqual(friendlyErrors(['label.fr est requis pour un nouveau fond.']), ['Donnez un nom à votre création.']);
  assert.match(friendlyErrors(['camera : fov doit être compris entre 10 et 100 degrés.'])[0], /champ de vision/);
  assert.deepEqual(friendlyErrors(['autre chose']), ['autre chose']);
  assert.deepEqual(friendlyErrors(undefined), []);
});

test('préférences : valeurs inconnues remplacées, stockage absent toléré', () => {
  assert.deepEqual(sanitizePrefs({ help: false, step: 'enorme', compact: 'oui' }), { help: false, compact: false, pinPreview: true, step: 'normal' });
  assert.equal(readPrefs(null).step, 'normal');
  const storage = memory();
  writePrefs(storage, { step: 'fine' });
  assert.equal(readPrefs(storage).step, 'fine');
});

test('brouillon : relu à l’identique, refusé s’il est invalide', () => {
  const storage = memory(), store = createDraftStore(storage);
  assert.equal(store.load(), null);
  store.save(scene([element()]), true);
  assert.deepEqual(store.load(validateSceneData), { draft: scene([element()]), existing: true });
  store.save({ ...scene([element()]), base: 'inconnue' });
  assert.equal(store.load(validateSceneData), null);
  storage.data.set(DRAFT_KEY, '{illisible');
  assert.equal(store.load(), null);
});

test('ambiances : réglages acceptés par la scène et reconnus', () => {
  for (const mood of MOODS) {
    assert.doesNotThrow(() => validateSceneData({ ...scene([]), settings: mood.settings }));
    assert.equal(moodOf(mood.settings), mood.id);
  }
  assert.equal(moodOf({}), null);
});

test('variante au hasard : valide pour chaque type, les dimensions restent', () => {
  for (const type of Object.keys(ELEMENT_TYPES)) {
    const params = randomizeParams(type, defaultParams(type), seededRandom(7));
    assert.deepEqual(cleanParams(type, params), params);
    if ('height' in params) assert.equal(params.height, defaultParams(type).height);
  }
});

test('aperçu : intervalle borné ; recherche sans accents', () => {
  assert.ok(previewInterval(0) > 150);
  assert.equal(previewInterval(1000), 600);
  assert.equal(matchesQuery('buches', 'Tas de bûches'), true);
  assert.equal(matchesQuery('luge', 'Tas de bûches'), false);
});
