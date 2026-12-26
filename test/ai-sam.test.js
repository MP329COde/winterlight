import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapesFromSam, halves, mergeShapes } from '../src/ai/sam-shapes.js';
import { planFromShapes } from '../src/ai/trace.js';

const mask = (box, extra = {}) => ({ score: .9, box, color: '#9a6b42', lines: [], polygon: [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]], ...extra });

test('les masques de SAM 3 deviennent un tracé constructible', () => {
  const shapes = shapesFromSam({
    wall: [mask([200, 300, 450, 800], { color: '#202226' }), mask([450, 300, 700, 800])],
    window: [mask([300, 500, 360, 600]), mask([302, 502, 362, 598], { score: .5 })],
    staircase: [mask([350, 780, 450, 900])],
    'balcony railing': [mask([150, 700, 750, 780])],
    'pine tree': [mask([20, 100, 120, 800]), mask([300, 100, 380, 500])]
  });
  const of = kind => shapes.filter(shape => shape.kind === kind);
  assert.deepEqual(of('volume').map(v => v.material), ['black', 'wood']);
  assert.equal(of('window').length, 1);
  assert.deepEqual(of('window')[0].points, [[300, 600], [300, 500], [360, 500], [360, 600]]);
  assert.equal(of('tree').length, 1, 'le sapin caché derrière la maison est écarté');
  const plan = planFromShapes(shapes);
  assert.deepEqual([plan.decks[0].floor_line, plan.decks[0].base], [780, 900]);
  assert.deepEqual(plan.decks[0].stairs, [350, 450]);
});

test('une verrière en pointe donne deux baies en pente, une baie droite reste à quatre coins', () => {
  const gable = { kind: 'window', box: [300, 200, 500, 500], polygon: [[300, 500], [300, 340], [400, 200], [500, 340], [500, 500]] };
  const [left, right] = halves(gable);
  assert.deepEqual(left, [[300, 500], [300, 340], [400, 200], [400, 500]]);
  assert.deepEqual(right, [[400, 500], [400, 200], [500, 340], [500, 500]]);
  assert.equal(halves({ kind: 'window', box: [0, 0, 200, 100], polygon: [[0, 100], [0, 0], [200, 0], [200, 100]] }).length, 1);
});

test('une guirlande de sapin et son fil d’ampoules ne comptent qu’une fois', () => {
  const line = [[100, 400], [200, 410], [300, 400]];
  const mask = (box, lines) => ({ score: .8, box, polygon: [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]]], lines, color: '#806040' });
  const shapes = shapesFromSam({ 'christmas garland': [mask([100, 390, 300, 420], [line])], 'string lights': [mask([100, 392, 300, 418], [line]), mask([600, 100, 800, 130], [line])] });
  const garlands = shapes.filter(shape => shape.kind === 'garland');
  assert.deepEqual(garlands.map(shape => shape.greenery), [true, false]);
});

test('les deux IA réunies : SAM prime, le modèle ajoute seulement ce qui manque', () => {
  const box = (kind, x0, y0, x1, y1) => ({ kind, points: [[x0, y0], [x1, y1]] });
  const merged = mergeShapes([box('window', 0, 0, 100, 100), box('roof', 0, 0, 500, 100)], [box('door', 10, 10, 90, 90), box('window', 300, 300, 400, 400), box('roof', 0, 0, 50, 50), box('water', 0, 800, 999, 999)]);
  assert.deepEqual(merged.map(shape => shape.kind), ['window', 'roof', 'window', 'water']);
  assert.equal(mergeShapes([box('beam', 0, 100, 500, 100)], [box('beam', 0, 101, 500, 101)]).length, 1, 'les lignes ne sont pas doublées');
});
