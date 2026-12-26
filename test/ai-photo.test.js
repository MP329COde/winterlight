import test from 'node:test';
import assert from 'node:assert/strict';
import { alignment, locate, makeView, measureRoom, normalizeBox, project, projectBox } from '../src/ai/photo-layout.js';
import { CAMERA_STEPS, cameraChanged, frameCamera, moveCamera, solveCamera } from '../src/ai/camera.js';
import { parseCamera } from '../src/ai/commands.js';
import { planExterior } from '../src/ai/architecture.js';
import { fitCamera } from '../src/ai/camera.js';
import { validateRecipe } from '../src/model-parts.js';

const camera = { position: [0, 1.6, 6], target: [0, 1.6, 0], fov: 55 };

test('un cadre sur la photo redonne la place et la taille de l’objet', () => {
  const view = makeView(camera, 16 / 9), box = { min: [-1.5, 0, -1], max: [-.5, 1.2, -.99] };
  const seen = locate(view, projectBox(view, box), {});
  assert.ok(Math.abs(seen.position[0] + 1) < .05 && Math.abs(seen.position[2] + 1) < .05, seen.position.join());
  assert.ok(Math.abs(seen.width - 1) < .05 && Math.abs(seen.height - 1.2) < .05);
  const moved = alignment(view, projectBox(view, box), { min: [.5, 0, -1], max: [1.5, 1.2, -.99] });
  assert.ok(Math.abs(moved.move[0] + 2) < .1);
  assert.deepEqual(normalizeBox([100, 500, 300, 900]), [.1, .5, .3, .9]);
});

test('le mur du fond donne les dimensions de la pièce', () => {
  const view = makeView({ position: [0, 1.6, 6.6], target: [0, 1.6, 0], fov: 55 }, 16 / 9);
  const room = measureRoom({ backWall: projectBox(view, { min: [-5, 0, -5], max: [5, 3.5, -5] }), cameraHeight: 1.6, fov: 55, aspect: 16 / 9 });
  assert.ok(Math.abs(room.width - 10) < .2 && Math.abs(room.height - 3.5) < .2 && Math.abs(room.depth - 10) < .3);
});

test('l’angle de la caméra est retrouvé à partir des coins et du point de fuite', () => {
  const yaw = 14 * Math.PI / 180, position = [-2, 1.5, 5.5];
  const view = makeView({ position, target: [position[0] + Math.sin(yaw), position[1], position[2] - Math.cos(yaw)], fov: 60 }, 16 / 9);
  const corners = Object.fromEntries([['floor_left', [-6, 0, -4.5]], ['floor_right', [6, 0, -4.5]], ['ceiling_left', [-6, 5, -4.5]], ['ceiling_right', [6, 5, -4.5]]]
    .map(([name, point]) => [name, project(view, point)]));
  const solved = solveCamera({ corners, vanishing: project(view, [position[0], position[1], -1000]), cameraHeight: 1.5, aspect: 16 / 9 });
  assert.ok(Math.abs(solved.angle - 14) < 1.5, String(solved.angle));
  assert.ok(Math.abs(solved.camera.fov - 60) < 4 && Math.abs(solved.width - 12) < .8);
});

test('le cadrage garde les sujets entiers dans l’image', () => {
  const boxes = [{ min: [-3, 0, -5], max: [3, 4, -3] }];
  for (const angle of ['front', 'three_quarter_left', 'high', 'close']) {
    const view = makeView(frameCamera(boxes, { angle }), 16 / 9), seen = projectBox(view, boxes[0]);
    assert.ok(seen.every(value => value >= 0 && value <= 1), `${angle} : ${seen}`);
  }
});

test('un ordre de caméra produit un mouvement visible', () => {
  const camera = { position: [0, 2, 8], target: [0, 1.5, 0], fov: 55 };
  for (const [name, step] of Object.entries(CAMERA_STEPS)) if (name !== 'front') assert.ok(cameraChanged(camera, moveCamera(camera, step)), name);
  assert.ok(!cameraChanged(camera, { ...camera, position: [.02, 2, 8] }));
});

test('un ordre de caméra clair est reconnu, le reste est laissé au modèle', () => {
  assert.deepEqual(parseCamera('recule la caméra'), { move: 'farther', amount: 1 });
  assert.equal(parseCamera('mets la vue un peu plus haut').move, 'higher');
  assert.equal(parseCamera('dézoome la caméra').move, 'zoom_out');
  assert.equal(parseCamera('la caméra est mal placée'), null);
  assert.equal(parseCamera('recule le canapé'), null);
});

test('une maison en volumes donne des recettes valides, cadrées comme sur la photo', () => {
  const plan = planExterior({ blocks: [{ width: 7, depth: 6, height: 3, roof: 'gable', rise: 3, openings: [{ width: 5, height: 5, to_roof: true }, { face: 'right', type: 'door', width: 1 }] }, { x: 5, width: 4, depth: 5, height: 3, roof: 'shed' }, { x: -5, width: 4, depth: 4, height: 2.6, roof: 'flat' }],
    decks: [{ width: 8, depth: 2.5, stairs: { x: 2 } }], chimneys: [{ x: 1 }] });
  assert.equal(plan.pieces.length, 5);
  for (const piece of plan.pieces) validateRecipe({ id: 'x', name: 'x', parts: piece.parts });
  assert.ok(plan.pieces[3].lines.length >= 4);
  const bounds = { min: [-4, 0, -9], max: [4, 6, -3] }, frame = [.2, .15, .7, .75];
  const camera = fitCamera(bounds, frame, { angle: 20, cameraHeight: 2 });
  assert.ok(camera.error < .08, String(camera.error));
  const seen = projectBox(makeView(camera, 16 / 9), bounds);
  assert.ok(Math.abs(seen[0] - .2) < .08 && Math.abs(seen[2] - .7) < .08, seen.join());
});
