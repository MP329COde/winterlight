import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ELEMENT_TYPES, SceneDataError, baseObjectLabel, createSceneData, isEffectObject, serializeSceneData, validTarget, validateSceneData } from '../src/scene-data.js';
import { createSceneOverlay, resolveTarget, targetOf } from '../src/scene-overlay.js';
import { TRACK_KINDS, layoutTracks, trackFrame } from '../src/snow-tracks.js';
import { propBuilders } from '../src/props.js';

const scene = (extra = {}) => ({ format: 1, id: 'vie', base: 'empty', label: { fr: 'Vie' }, ...extra });

test('nouveaux éléments de vie : valeurs par défaut, bornes et masquage persistant', () => {
  const types = ['tracks', 'snowdrift', 'snowman', 'lantern', 'logpile', 'sled'];
  const data = validateSceneData(scene({ elements: types.map(type => ({ id: type, type })) }));
  for (const element of data.elements) {
    assert.deepEqual(element.params, ELEMENT_TYPES[element.type].defaults);
    assert.equal(ELEMENT_TYPES[element.type].category, 'outdoor');
    for (const key of Object.keys(ELEMENT_TYPES[element.type].params)) assert.ok(ELEMENT_TYPES[element.type].help[key], `aide de ${element.type}.${key}`);
  }
  const bounded = validateSceneData(scene({ elements: [{ id: 't', type: 'tracks', hidden: true, params: { kind: 'ski', length: 500, density: 2.6 } }] }));
  assert.equal(bounded.elements[0].params.length, 40);
  assert.equal(bounded.elements[0].params.density, 3);
  assert.equal(bounded.elements[0].hidden, true);
  assert.match(serializeSceneData(bounded), /"hidden": true/);
  assert.throws(() => validateSceneData(scene({ elements: [{ id: 't', type: 'tracks', params: { kind: 'yeti' } }] })), SceneDataError);
  assert.throws(() => validateSceneData(scene({ elements: [{ id: 't', type: 'sled', hidden: 'oui' }] })), /hidden/);
});

test('cibles des objets de base : noms et chemins validés', () => {
  for (const ok of ['wicker', '/0/3', 'decorated-tree/1/0', 'conifer:nordmann']) assert.ok(validTarget(ok), ok);
  for (const bad of ['', '/', '/a/2', 'x/', 'a b/1', 'x'.repeat(121)]) assert.ok(!validTarget(bad), bad);
  const data = validateSceneData({ ...createSceneData({ id: 'fireplace' }), remove: ['/0/12'], overrides: [{ target: 'decorated-tree/1', position: [1, 0, 0] }] });
  assert.deepEqual(data.remove, ['/0/12']);
  assert.throws(() => validateSceneData({ ...createSceneData({ id: 'fireplace' }), overrides: [{ target: '/x/1', position: [0, 0, 0] }] }), /invalide/);
});

test('libellés lisibles : objets connus, repli pour un nom inconnu, effets techniques', () => {
  assert.equal(baseObjectLabel('chimney-smoke'), 'Fumée de cheminée');
  assert.equal(baseObjectLabel('sleeping-cat'), 'Chat endormi');
  assert.equal(baseObjectLabel('mystery-thing'), 'Mystery thing');
  assert.ok(isEffectObject('contact-shadow') && isEffectObject('haze') && !isEffectObject('sofa'));
});

function baseScene() {
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 3, .1), new THREE.MeshBasicMaterial());
  const facingA = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); facingA.name = 'hearth-facing';
  const facingB = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); facingB.name = 'hearth-facing';
  facingA.position.set(-1, 0, 0); facingB.position.set(1, 0, 0);
  const tree = new THREE.Group(); tree.name = 'decorated-tree';
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(), new THREE.MeshBasicMaterial());
  tree.add(trunk);
  room.add(wall, facingA, facingB, tree);
  scene.add(room);
  return { scene, room, wall, facingA, facingB, tree, trunk };
}

test('adressage : noms uniques, chemins pour les homonymes et les objets sans nom, ancre nommée', () => {
  const { scene, wall, facingA, facingB, tree, trunk } = baseScene();
  assert.equal(targetOf(scene, tree), 'decorated-tree');
  assert.equal(targetOf(scene, wall), '/0/0');
  assert.equal(targetOf(scene, facingB), '/0/2');
  assert.equal(targetOf(scene, trunk), 'decorated-tree/0');
  for (const object of [wall, facingA, facingB, tree, trunk]) assert.deepEqual(resolveTarget(scene, targetOf(scene, object)), [object]);
  // Ancien format : un nom porté par plusieurs objets les désigne tous.
  assert.deepEqual(resolveTarget(scene, 'hearth-facing'), [facingA, facingB]);
  assert.deepEqual(resolveTarget(scene, '/9/9'), []);
});

test('surcharge : chemins appliqués, aides de l’éditeur ignorées, état d’origine rétabli', () => {
  const { scene, wall, facingA, facingB } = baseScene();
  const data = validateSceneData({ ...createSceneData({ id: 'fireplace' }), remove: ['/0/0'], overrides: [{ target: '/0/2', position: [5, 0, 0] }] });
  const overlay = createSceneOverlay(scene, { textures: null, settings: {}, data, editor: true });
  overlay.apply({});
  assert.equal(wall.visible, false);
  assert.equal(facingB.position.x, 5);
  assert.equal(facingA.position.x, -1, 'l’homonyme ne bouge pas');
  // La racine de la surcharge, ajoutée après coup, ne décale pas les rangs.
  assert.equal(targetOf(scene, facingB), '/0/2');
  // Objet déplacé à la main puis surcharge retirée : position d'origine retrouvée.
  overlay.captureBase(facingA);
  facingA.position.x = 3;
  overlay.setBase({ ...data, remove: [], overrides: [] });
  assert.equal(facingA.position.x, -1);
  assert.equal(facingB.position.x, 1);
  assert.equal(wall.visible, true);
  overlay.setBase(data);
  overlay.dispose();
  assert.equal(wall.visible, true);
  assert.equal(facingB.position.x, 1);
});

test('surcharge : un élément masqué l’est dans la scène et le reste après modification', () => {
  const { scene } = baseScene();
  const data = validateSceneData(scene ? { ...createSceneData({ id: 'fireplace' }), elements: [{ id: 'luge', type: 'sled', hidden: true }] } : null);
  const overlay = createSceneOverlay(scene, { textures: null, settings: {}, data, editor: true });
  assert.equal(overlay.holder('luge').visible, false);
  overlay.setElement({ ...data.elements[0], hidden: false, position: [1, 0, 0] });
  assert.equal(overlay.holder('luge').visible, true);
  // Le document peut être modifié en place sans fausser la détection des changements.
  const spec = structuredClone(data.elements[0]);
  overlay.setElement(spec);
  spec.params.length = 1.5;
  const before = overlay.holder('luge');
  overlay.setElement(spec);
  assert.notEqual(overlay.holder('luge'), before, 'paramètre modifié : élément reconstruit');
  overlay.dispose();
});

test('traces : disposition déterministe, longueur et nombre de passages respectés', () => {
  for (const kind of Object.keys(TRACK_KINDS)) {
    const a = layoutTracks({ kind, length: 8, curve: 40, density: 2, seed: 4 });
    assert.deepEqual(a, layoutTracks({ kind, length: 8, curve: 40, density: 2, seed: 4 }));
    assert.ok(a.prints.length + a.grooves.length > 0, kind);
    for (const print of a.prints) assert.ok(print.s >= -0.05 && print.s <= 8.05 && Number.isFinite(print.x) && Number.isFinite(print.z), kind);
    if (TRACK_KINDS[kind].grooves) assert.equal(a.grooves.length, 2 * TRACK_KINDS[kind].grooves.length);
  }
  const one = layoutTracks({ kind: 'boots', length: 10, density: 1 }), three = layoutTracks({ kind: 'boots', length: 10, density: 3 });
  assert.ok(three.prints.length > one.prints.length * 2.5);
  assert.ok(Math.abs(one.prints.length - 10 / TRACK_KINDS.boots.step) <= 2);
  // Droite vers −Z ; virage à droite (+X) pour une courbure positive.
  assert.deepEqual([trackFrame(5, 10, 0).x, trackFrame(5, 10, 0).z], [0, -5]);
  assert.ok(trackFrame(10, 10, 90).x > 5);
});

test('accessoires procéduraux : construction et libération sans erreur', () => {
  for (const [type, build] of Object.entries(propBuilders)) {
    const spec = { id: type, type, params: { ...ELEMENT_TYPES[type].defaults } };
    const built = build(spec, { textures: null });
    let meshes = 0;
    built.object.traverse(child => { if (child.isMesh) meshes++; });
    assert.ok(meshes > 0, type);
    const box = new THREE.Box3().setFromObject(built.object);
    assert.ok(box.max.y > 0 && box.max.y < 3, `${type} hauteur ${box.max.y}`);
    built.animate?.(1.2);
    built.dispose();
  }
});
