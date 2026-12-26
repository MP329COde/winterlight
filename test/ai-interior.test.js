import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from '../src/ai/interior.js';
import { onWater } from '../tools/ai/executor.mjs';

const plan = { room: { items: [{ box: [100, 700, 350, 900], item: 'sofa' }, { box: [450, 600, 520, 700], item: 'armchair' }] },
  windows: [{ type: 'window', points: [[30, 700], [30, 200], [450, 200], [450, 700]], cols: 4, rows: 2 }], garlands: [], beams: [] };

test('une caméra tournée fait fuir les murs, sans déplacer les meubles sur la photo', () => {
  const straight = buildRoom(plan, { horizon: 550, fov: 55, camera_height: 1.8 }, 16 / 9);
  const turned = buildRoom(plan, { horizon: 550, fov: 55, camera_height: 1.8, yaw: 40 }, 16 / 9);
  const wall = made => made.meshes.find(mesh => mesh.name === 'Mur du fond').verts;
  assert.ok(Math.abs(wall(straight)[0][2] - wall(straight)[1][2]) < .01);
  assert.ok(Math.abs(wall(turned)[0][2] - wall(turned)[1][2]) > 1);
  const sofa = made => made.elements.find(element => element.type === 'furniture').position;
  // Le canapé reste à gauche de la photo, devant la caméra.
  assert.ok(sofa(turned)[0] < 0 && sofa(turned)[2] < 0, `${sofa(turned)}`);
});

test('un lac tracé ne reçoit pas de congère', () => {
  const water = { position: [0, .03, 0], params: { side: 'outline', shore: [[-5, -5, 0], [5, -5, 0], [5, 5, 0], [-5, 5, 0]] } };
  assert.equal(onWater(water, 0, 0), true);
  assert.equal(onWater(water, 8, 0), false);
});

test('des baies à droite donnent la pièce retournée', () => {
  const flipped = { ...plan, room: { items: plan.room.items.map(item => ({ ...item, box: [1000 - item.box[2], item.box[1], 1000 - item.box[0], item.box[3]] })) },
    windows: plan.windows.map(w => ({ ...w, points: [w.points[3], w.points[2], w.points[1], w.points[0]].map(([u, v]) => [1000 - u, v]) })) };
  const camera = { horizon: 550, fov: 55, camera_height: 1.8, yaw: 40 };
  const left = buildRoom(plan, camera, 16 / 9), right = buildRoom(flipped, { ...camera, mirror: true }, 16 / 9);
  const sofa = made => made.elements.find(element => element.type === 'furniture').position;
  assert.ok(Math.abs(sofa(left)[0] + sofa(right)[0]) < .01);
  assert.equal(sofa(left)[2], sofa(right)[2]);
});
