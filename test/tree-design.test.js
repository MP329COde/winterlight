import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4 } from 'three';
import { cleanProgram, programLevel, PROGRAM_PRESETS } from '../src/blink-program.js';
import { TREE_PRESETS, presetDesign, cleanDesign, resolveDesign, GARLAND_TYPES, GARLAND_PATHS } from '../src/tree-design.js';
import { TREE_MODELS } from '../src/tree-models.js';
import { validateTreeModel, serializeTreeModel, BUILTIN_TREE_DEFINITIONS } from '../src/tree-model-data.js';
import { createDecoratedTree } from '../src/christmas-tree.js';
import { defaults, importSettings, exportSettings } from '../src/settings.js';
import { setLightProgram, lightLevel } from '../src/lighting.js';
import { ELEMENT_TYPES, cleanElementParams } from '../src/scene-data.js';

const textures = { pbr: () => ({}), needles: () => null };
const finite = root => root.traverse(mesh => {
  if (!mesh.isMesh) return;
  assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite), mesh.name);
  if (mesh.isInstancedMesh) assert.ok(mesh.instanceMatrix.array.every(Number.isFinite), mesh.name);
});

test('programme de clignotement : la grille donne l’éclat de chaque voie, avec ou sans fondu', () => {
  const program = cleanProgram({ channels: 2, tempo: 1, steps: [[1, 0], [0, 1]] });
  assert.ok(programLevel(program, 0, 0) > 1.3 && programLevel(program, 0, 1) < .1);
  assert.ok(programLevel(program, 1.01, 1) > 1.3);
  const faded = { ...program, fade: true };
  const mid = programLevel(faded, .5, 0);
  assert.ok(mid > .5 && mid < 1);
  assert.equal(cleanProgram({ steps: [] }), undefined);
  assert.equal(cleanProgram({ channels: 40, steps: [[5, -1]] }).channels, 8);
  for (const preset of PROGRAM_PRESETS) assert.deepEqual(cleanProgram(preset.program), preset.program, preset.id);
  setLightProgram(program);
  assert.ok(lightLevel(0, 'program', 0) > .9 && lightLevel(0, 'program', 1) < .1);
  const saved = importSettings(exportSettings({ ...defaults, lightAnimation: 'program', lightProgram: program }));
  assert.deepEqual(saved.lightProgram, program);
  assert.equal(saved.lightAnimation, 'program');
  const params = cleanElementParams('stringlights', { blink: 'program', program });
  assert.deepEqual(params.program, program);
});

test('dispositions : toutes valides et construites sur des silhouettes très différentes', () => {
  const tree = createDecoratedTree({ textures, quality: 'low' });
  for (const preset of TREE_PRESETS) {
    const design = presetDesign(preset.id);
    assert.ok(design.ornaments.length >= 30, preset.id);
    assert.deepEqual(cleanDesign(design), design, preset.id);
    // Réparties tout autour du tronc, et non en une seule spirale.
    const quarters = [0, 0, 0, 0];
    for (const item of design.ornaments) quarters[Math.floor(item.angle / (Math.PI / 2)) % 4]++;
    assert.ok(Math.min(...quarters) > design.ornaments.length * .12, `${preset.id} ${quarters}`);
  }
  for (const id of ['nordmann', 'fuseau-sombre', 'pin-candelabre']) for (const preset of TREE_PRESETS) {
    tree.apply({ ...defaults, treeQuality: 'low', treeModel: id, treeDecor: preset.id });
    finite(tree.root.getObjectByName('tree-design'));
    tree.animate(1, 'steady');
  }
});

test('décoration libre : chaque matière sur chaque trajet, et retour à l’habillage d’origine', () => {
  const tree = createDecoratedTree({ textures, quality: 'low' });
  const points = [[.2, 0, 1], [.5, 2, 1], [.8, 4, 1]];
  for (const type of Object.keys(GARLAND_TYPES)) for (const path of Object.keys(GARLAND_PATHS)) {
    tree.setDecor({ ornaments: [{ shape: 'band', finish: 'glass', t: .5 }], garlands: [{ type, path, points, lit: true, blink: 'program', program: PROGRAM_PRESETS[0].program }] });
    finite(tree.root.getObjectByName('tree-design'));
    finite(tree.root.getObjectByName('tree-design-lights'));
    tree.animate(2, 'steady');
  }
  assert.equal(tree.root.getObjectByName('tree-ribbon').visible, false);
  tree.setDecor('origin');
  assert.equal(tree.root.getObjectByName('tree-design').children.length, 0);
  assert.equal(tree.root.getObjectByName('tree-ribbon').visible, true);
});

test('une suspension se pose sur la branche demandée', () => {
  const tree = createDecoratedTree({ textures, quality: 'low' });
  const height = angle => {
    tree.setDecor({ ornaments: [{ t: angle, angle: 0 }] });
    const matrix = new Matrix4(); tree.root.getObjectByName('tree-design-ornaments:ball:lacquer').getMatrixAt(0, matrix);
    return matrix.elements[13];
  };
  assert.ok(height(.8) > height(.3) + 1);
});

test('la décoration s’enregistre avec le modèle de sapin', () => {
  const base = BUILTIN_TREE_DEFINITIONS[0], decor = presetDesign('royal');
  const saved = JSON.parse(serializeTreeModel({ ...base, decor }));
  assert.deepEqual(validateTreeModel(saved).decor, decor);
  assert.deepEqual(resolveDesign('model', decor), decor);
  assert.equal(resolveDesign('origin', decor), null);
  assert.equal(resolveDesign('model', undefined), null);
  assert.ok(ELEMENT_TYPES.tree.params.decor.values.includes('royal'));
  assert.ok(TREE_MODELS.length >= 42);
});
