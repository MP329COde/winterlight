import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOperation } from '../src/ai/scene-ops.js';
import { isStructure, limitBatch, noteProgress, orderError } from '../src/ai/steps.js';
import { createSceneData } from '../src/scene-data.js';

test('un élément refusé n’annule pas le lot', () => {
  const doc = createSceneData({ id: 'essai', label: 'Essai' });
  const result = applyOperation(doc, 'add_elements', { elements: [{ type: 'gift', position: [0, 0, 0] }, { type: 'primitive', name: 'mur', position: [0, 0, 0], params: { size: 2 } }] });
  assert.equal(result.doc.elements.length, 1);
  assert.match(result.note, /Refusé.*mur.*size/);
});

test('lot trop grand : début exécuté, reste annoncé', () => {
  const { args, note } = limitBatch('add_elements', { elements: Array.from({ length: 27 }, (_, i) => ({ name: `e${i}` })) });
  assert.equal(args.elements.length, 8);
  assert.match(note, /PAS ENCORE faits \(19\) : e8/);
});

test('reproduction d’une photo : caméra, architecture, puis mobilier', () => {
  const progress = { camera: false, structure: false };
  const chair = { id: 'x', place: {} };
  assert.match(orderError('use_asset', chair, progress), /set_camera/);
  noteProgress('set_camera', {}, progress);
  assert.match(orderError('use_asset', chair, progress), /architecture/);
  const floor = { parts: [{ shape: 'box', size: [16, .1, 12] }], place: {} };
  assert.equal(orderError('build_model', floor, progress), null);
  noteProgress('build_model', floor, progress);
  assert.equal(orderError('use_asset', chair, progress), null);
  assert.equal(orderError('use_asset', chair, null), null);
  assert.equal(isStructure([{ size: [.2, .2, .2], repeat: { count: 20, offset: [.3, 0, 0] } }]), true);
});

test('boucle : le même objet n’est pas reconstruit sans fin', async () => {
  const { repeatError } = await import('../src/ai/steps.js');
  const history = {}, frame = { parts: [{ shape: 'box', size: [.1, 10, .1] }] };
  for (let i = 0; i < 3; i++) assert.equal(repeatError('build_model', frame, history), null);
  assert.match(repeatError('build_model', frame, history), /arrange_copies/);
  assert.equal(repeatError('build_model', { parts: [{ shape: 'box', size: [1, 1, 1] }] }, history), null);
});

test('une liste de tâches précède la construction', () => {
  const progress = { plan: false, camera: false, structure: false };
  assert.match(orderError('build_room', {}, progress), /plan/);
  noteProgress('plan', {}, progress);
  assert.equal(orderError('build_room', {}, progress), null);
});

test('une position rangée dans params est remise à sa place', async () => {
  const { applyOperation } = await import('../src/ai/scene-ops.js');
  const { createSceneData } = await import('../src/scene-data.js');
  const { doc } = applyOperation(createSceneData({ id: 'essai', base: 'empty' }), 'add_elements', { elements: [{ type: 'tree', params: { position: [1, 0, 2] }, model: 'content/models/absent.glb' }] });
  assert.deepEqual(doc.elements[0].position, [1, 0, 2]);
  assert.equal(doc.elements[0].model, undefined);
});

test('le mobilier composé reste dans la pièce et s’ajoute à la scène', async () => {
  const { planFurnish } = await import('../src/ai/furnish.js');
  const { applyOperation } = await import('../src/ai/scene-ops.js');
  const { createSceneData } = await import('../src/scene-data.js');
  const plan = planFurnish({ living: [99, 99] }, { width: 9, depth: 8, height: 5 });
  for (const { position } of [...plan.pieces, ...plan.elements]) assert.ok(Math.abs(position[0]) <= 4.5 && Math.abs(position[2]) <= 4.7, String(position));
  assert.equal(plan.pieces.filter(item => /^Chaise/.test(item.name)).length, 8);
  const { doc } = applyOperation(createSceneData({ id: 'essai', base: 'empty' }), 'add_elements', { elements: plan.elements });
  assert.equal(doc.elements.length, plan.elements.length);
});

test('une pièce en bois avec mezzanine et cuisine se construit', async () => {
  const { planRoom } = await import('../src/ai/room.js');
  const room = planRoom({ width: 11, depth: 9, height: 5.5, windows: 6, wall_material: 'wood', mezzanine: true, kitchen: true, stove: true, pendants: 3, view: 'lake' });
  for (const piece of room.pieces) assert.ok(piece.parts.length >= 1 && piece.parts.length <= 200, piece.key);
  assert.equal(room.mezzanine.side, 1);
});

test('la fiche d’analyse refuse un survol et précède la construction', async () => {
  const { briefText, normalizeBrief } = await import('../src/ai/brief.js');
  assert.throws(() => normalizeBrief({ elements: [{ name: 'sol' }] }), /trop courte/);
  const brief = normalizeBrief({ camera: { view_angle: 12 }, elements: Array.from({ length: 9 }, (_, i) => ({ name: `élément ${i}`, zone: 'fond' })) });
  assert.match(briefText(brief), /angle 12°/);
  const progress = { analysis: false, plan: false, camera: false, structure: false };
  assert.match(orderError('build_room', {}, progress), /analyze/);
  noteProgress('analyze', {}, progress);
  assert.match(orderError('build_room', {}, progress), /plan/);
});
