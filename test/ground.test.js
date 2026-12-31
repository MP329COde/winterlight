import { GROUND_TILES, groundTexture } from '../src/ground-textures.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyStroke, buildField, cellAt, cellPoint, SURFACES, cleanStrokes, createField, GRID_SIDE, heightAt } from '../src/ground.js';
import { fillLevel, findBasin, LAKES, lakeStrokes, waterBody } from '../src/pond.js';
import { cleanWorksite, progress } from '../src/worksite.js';
import { createSceneData, serializeSceneData, validateSceneData } from '../src/scene-data.js';

const square = [[-4, -4], [4, -4], [4, 4], [-4, 4]];

test('monter, creuser et pic changent le relief là où l’on peint', () => {
  const up = buildField([{ op: 'raise', r: 2, f: 1, p: [[0, 0]] }]);
  assert.ok(heightAt(up, 0, 0) > .9);
  assert.equal(heightAt(up, 6, 0), 0);
  assert.ok(heightAt(buildField([{ op: 'lower', r: 2, f: 1, p: [[0, 0]] }]), 0, 0) < -.9);
  const peak = buildField([{ op: 'peak', r: 3, f: 3, p: [[0, 0]] }]);
  assert.ok(heightAt(peak, 0, 0) > 2.9 && heightAt(peak, 1.5, 0) < 1.2, 'cime pointue');
});

test('une zone borne le pinceau et se remplit d’un coup', () => {
  const clipped = buildField([{ op: 'raise', r: 3, f: 1, p: [[4, 0]], zone: square }]);
  assert.ok(heightAt(clipped, 3, 0) > 0);
  assert.equal(heightAt(clipped, 5, 0), 0);
  const filled = buildField([{ op: 'raise', r: 1, f: 2, fill: true, zone: square }]);
  assert.ok(Math.abs(heightAt(filled, 0, 0) - 2) < .001);
  assert.equal(heightAt(filled, 5, 0), 0);
});

test('herbe puis neige : la couverture suit le dernier geste', () => {
  const field = buildField([{ op: 'grass', r: 2, f: 1, p: [[0, 0]] }]);
  const centre = 128 * 257 + 128;
  assert.equal(field.snow[centre], 0);
  applyStroke(field, { op: 'snow', r: 2, f: 1, p: [[0, 0]] });
  assert.equal(field.snow[centre], 1);
  assert.equal(createField().snow[centre], 1);
});

test('gestes invalides refusés', () => {
  assert.equal(cleanStrokes([{ op: 'explode', r: 1, f: 1, p: [[0, 0]] }]), undefined);
  assert.equal(cleanStrokes([{ op: 'raise', r: 1, f: 1, fill: true }]), undefined);
  assert.equal(cleanStrokes([{ op: 'raise', r: 1, f: 1, p: [] }]), undefined);
});

test('le terrain et le plan de travail sont enregistrés avec la scène', () => {
  const data = createSceneData({ id: 'essai-terrain', label: 'Essai' });
  data.elements = [{ id: 'terrain-1', type: 'ground', params: { strokes: [{ op: 'raise', r: 2, f: 1, p: [[0, 0]] }] } }];
  data.worksite = { zones: [{ id: 'zone-1', name: 'Fond', points: square }], tasks: [{ id: 'tache-1', title: 'Colline', zone: 'zone-1', steps: [{ title: 'Monter', done: true }, { title: 'Enneiger' }] }] };
  const read = validateSceneData(JSON.parse(serializeSceneData(data)));
  assert.equal(read.elements[0].params.strokes.length, 1);
  assert.equal(read.worksite.tasks[0].zone, 'zone-1');
  assert.deepEqual(progress(read.worksite), { done: 1, total: 2 });
});

test('une zone supprimée se détache de ses tâches', () => {
  assert.equal(cleanWorksite({ zones: [], tasks: [{ id: 'tache-1', title: 'A', zone: 'zone-1', steps: [] }] }).tasks[0].zone, undefined);
  assert.equal(cleanWorksite({ zones: [], tasks: [] }), null);
});

test('eau : un creux se remplit sous son bord, un sol plat n’en retient pas', () => {
  const dug = buildField([{ op: 'lower', r: 3, f: 1.5, p: [[0, 0]], paint: 'rock' }]);
  const heightOf = cell => dug.height[cell];
  const basin = findBasin(heightOf, GRID_SIDE, cellAt(1, 0));
  assert.ok(basin && basin.depth > 1);
  assert.equal(basin.deepest, cellAt(0, 0));
  assert.ok(fillLevel(basin, 1) < basin.spill && fillLevel(basin, .5) < fillLevel(basin, 1));
  const body = waterBody(heightOf, GRID_SIDE, basin.deepest, 5);
  assert.ok(body.level < 0 && !body.cells.has(cellAt(10, 0)), 'jamais de débordement');
  assert.equal(findBasin(cell => createField().height[cell], GRID_SIDE, cellAt(0, 0)), null);
});

test('eau : une mare ne s’étale pas sur les ondulations du sol naturel', () => {
  const field = buildField([{ op: 'lower', r: 2.5, f: 1, p: [[0, 0]] }]);
  // Sol naturel creux par endroits, entouré d’un bourrelet lointain.
  const base = cell => { const [x, z] = cellPoint(cell); return Math.hypot(x, z) > 12 ? .2 : Math.sin(x) * .03; };
  const heightOf = cell => base(cell) + field.height[cell];
  const open = cell => Math.abs(field.height[cell]) < .02;
  const spread = findBasin(heightOf, GRID_SIDE, cellAt(0, 0)), held = findBasin(heightOf, GRID_SIDE, cellAt(0, 0), { open });
  assert.ok(held && held.cells.size < 400 && held.cells.size < spread.cells.size / 3, `${held?.cells.size} / ${spread.cells.size}`);
});

test('matières du sol : une par surface, raccordables et toujours identiques', () => {
  assert.deepEqual(Object.keys(GROUND_TILES), Object.keys(SURFACES));
  for (const name of Object.keys(SURFACES)) {
    const { color, detail } = groundTexture(name, 64);
    assert.equal(color.length, 64 * 64 * 4); assert.equal(detail.length, 64 * 64 * 4);
    assert.deepEqual(groundTexture(name, 64).color, color);
    // Le saut d'un bord à l'autre ne dépasse pas ceux de l'intérieur.
    const jump = (a, b) => { let sum = 0; for (let y = 0; y < 64; y++) sum += Math.abs(color[(y * 64 + a) * 4] - color[(y * 64 + b) * 4]); return sum / 64; };
    let inside = 0;
    for (let x = 0; x < 63; x++) inside = Math.max(inside, jump(x, x + 1));
    assert.ok(jump(63, 0) <= inside * 1.2 + 2, `${name} : ${jump(63, 0)} / ${inside}`);
  }
});

test('lacs tout prêts : des gestes valides qui creusent de quoi verser l’eau', () => {
  for (const id of Object.keys(LAKES)) {
    const strokes = cleanStrokes(lakeStrokes(id, 2, -3, 3));
    assert.ok(strokes, id);
    const field = buildField(strokes);
    assert.ok(findBasin(cell => field.height[cell], GRID_SIDE, cellAt(2, -3))?.depth > .25, id);
  }
});
