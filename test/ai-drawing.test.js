import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDrawingView, mergePlan, onPlane, sketch, treesFrom, decksFrom, interiorFrom } from '../src/ai/drawing.js';
import { facadesOf, houseModel, zonesOf } from '../src/ai/house-model.js';
import { project } from '../src/ai/photo-layout.js';

const plan = { horizon: 520, volumes: [
  { name: 'Pignon', outline: [[300, 700], [300, 480], [450, 250], [600, 480], [600, 700]] },
  { name: 'Aile', outline: [[600, 690], [600, 420], [850, 500], [850, 690]], material: 'black' }],
  windows: [{ box: [380, 420, 520, 690], panes: [4, 2] }, { box: [650, 520, 720, 690], type: 'door' }], beams: [{ line: [[300, 560], [600, 560]] }],
  decks: [{ left: 250, right: 700, base: 760, floor_line: 710, stairs: [400, 480] }], trees: [{ kind: 'fir', box: [80, 200, 180, 720] }], interior: [{ kind: 'tree', box: [400, 450, 470, 680] }] };
const view = makeDrawingView(plan, 16 / 9);

test('la maison modélisée se superpose au dessin', () => {
  const { meshes, volumes, holes, lost } = houseModel(view, plan);
  assert.deepEqual(lost, []);
  assert.equal(holes, 2);
  const [gable] = volumes;
  gable.outline.forEach(([u, v], i) => {
    const seen = project(view, gable.front[i]);
    assert.ok(Math.abs(seen[0] - u) < .005 && Math.abs(seen[1] - v) < .005, String(seen));
  });
  const names = meshes.map(mesh => mesh.name);
  for (const expected of ['Pignon', 'Toit Pignon 1', 'Toit Pignon 2', 'Toit Aile 1', 'Vitre 1 verre', 'Porte 2', 'Terrasse 1', 'Poutre 1']) assert.ok(names.includes(expected), expected);
  assert.ok(meshes.find(mesh => mesh.name === 'Pignon').cuts.length === 2);
  assert.ok(meshes.every(mesh => mesh.verts.every(vertex => vertex.every(Number.isFinite)) && mesh.faces.every(face => face.every(i => i < mesh.verts.length))));
  assert.ok(!houseModel(view, plan, ['volumes']).meshes.some(mesh => mesh.kind === 'roof'));
});

test('arbres, terrasses, intérieur et zones sortent du même dessin', () => {
  const facades = facadesOf(houseModel(view, plan).volumes);
  const [tree] = treesFrom(view, plan);
  assert.ok(tree.height > 2 && tree.x < 0);
  assert.ok(decksFrom(view, plan)[0].height > .1);
  assert.equal(interiorFrom(view, plan, facades)[0].items[0].kind, 'tree');
  assert.ok(sketch(plan).length > 5);
  assert.equal(zonesOf(plan, 'openings').length, 2);
  assert.equal(mergePlan(plan, { trees: [] }).volumes.length, 2);
  assert.ok(Math.abs(onPlane(view, .5, .5, -10)[2] + 10) < 1e-9);
});
