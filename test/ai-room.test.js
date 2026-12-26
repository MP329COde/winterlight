import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { planRoom, mergedKinds, seatYaw } from '../src/ai/room.js';
import { runTool } from '../tools/ai/executor.mjs';
import { readScene, readRecipe } from '../tools/scene-files.mjs';

test('noms fusionnés refusés, noms simples acceptés', () => {
  for (const name of ['murs-plafond', 'mezzanine-escalier', 'Table et chaises', 'sofa with coffee table']) assert.ok(mergedKinds(name), name);
  for (const name of ['Mur du fond', 'Table basse', 'garde-corps', 'table de chevet', 'Canapé trois places']) assert.ok(!mergedKinds(name), name);
});

test('un siège dos à la table est retourné vers elle', () => {
  const table = { id: 'table', type: 'model', name: 'Table basse', position: [0, 0, 0], rotation: [0, 0, 0] };
  const sofa = { id: 'canape', type: 'model', name: 'Canapé', position: [0, 0, 2], rotation: [0, 0, 0] };
  assert.equal(Math.abs(seatYaw(sofa, [table, sofa])), 180);
  assert.equal(seatYaw({ ...sofa, rotation: [0, 180, 0] }, [table, sofa]), null);
});

test('build_room : un élément par objet, verre transparent, abri, sans doublon au second appel', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wl-room-'));
  const ctx = { dir, config: { style: 'realistic', onlineAssets: false }, state: { scene: null } };
  await runTool('create_scene', { label: 'Chalet' }, ctx);
  await runTool('build_room', { view: 'lake', mezzanine: true, height: 5.5 }, ctx);
  const doc = await readScene(dir, ctx.state.scene);
  const names = doc.elements.map(element => element.name);
  for (const name of ['Sol', 'Mur gauche', 'Mur droit', 'Mur du fond', 'Plafond', 'Poutre 1', 'Mezzanine', 'Escalier', 'Lac gelé', 'Ponton']) assert.ok(names.includes(name), name);
  assert.equal(names.filter(name => name.startsWith('Baie')).length, 3);
  assert.ok(doc.elements.find(element => element.name === 'Sol').params.shelterWidth > 0);
  const glass = doc.elements.find(element => element.name.startsWith('Baie')).model.split('/').pop().replace('.glb', '');
  assert.ok((await readRecipe(dir, glass)).parts.some(part => part.opacity < .2));
  const count = doc.elements.length;
  await runTool('build_room', { view: 'lake', mezzanine: true, height: 5.5 }, ctx);
  assert.equal((await readScene(dir, ctx.state.scene)).elements.length, count);
  assert.ok(planRoom({ width: 99 }).width <= 24);
});

test('build_room reprend les dimensions de la fiche quand l’appel les omet', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wl-brief-'));
  const ctx = { dir, config: { style: 'realistic', onlineAssets: false }, state: { scene: null, reference: { mime: 'image/jpeg', data: '' }, brief: { camera: { view_angle: 12, camera_height: null, fov: null, note: '' }, room: { width: 15, depth: 13, height: 7, note: '' } } } };
  await runTool('create_scene', { label: 'Fiche' }, ctx);
  const { text } = await runTool('build_room', { view: 'lake' }, ctx);
  assert.match(text, /15 × 13 × 7 m/);
});

test('toit à deux pentes : murs latéraux plus bas, pans inclinés opposés, pignon vitré', () => {
  const room = planRoom({ roof: 'gable', width: 14, height: 7.5, windows: 5, mezzanine: true });
  const piece = key => room.pieces.find(item => item.key === key);
  assert.ok(piece('mur-gauche').parts[0].size[1] < 7.5 * .7);
  const [left, right] = piece('plafond').parts;
  assert.ok(left.rotation[2] > 0 && right.rotation[2] === -left.rotation[2]);
  assert.equal(piece('pignon').parts[0].shape, 'extrude');
  assert.ok(piece('faitiere'));
  assert.ok(!planRoom({ width: 14 }).pieces.some(item => item.key === 'pignon'));
});

test('reproduction d’une photo : architecture verrouillée, pas de sapin en cônes, ciel « day » accepté', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wl-guard-'));
  const ctx = { dir, config: { style: 'realistic', onlineAssets: false }, state: { scene: null } };
  await runTool('create_scene', { label: 'Chalet' }, ctx);
  ctx.state.reference = { mime: 'image/jpeg', data: '' };
  await runTool('build_room', { roof: 'gable', mezzanine: true, camera_height: 1.2, fov: 75 }, ctx);
  const doc = await readScene(dir, ctx.state.scene);
  assert.ok(doc.camera.position[1] >= 2.8 && doc.camera.fov <= 62);
  const floor = doc.elements.find(element => element.name === 'Sol');
  await assert.rejects(runTool('update_elements', { updates: [{ id: floor.id, position: [1, 0, 0] }] }, ctx), /Déplacement refusé/);
  await assert.rejects(runTool('build_model', { name: 'sapin décoré', parts: [{ shape: 'cone', size: [1, 1, 1] }] }, ctx), /type « tree »/);
  await runTool('set_scene_settings', { settings: { skyMood: 'day' } }, ctx);
  assert.match((await runTool('get_catalog', { section: 'components' }, ctx)).text, /./);
});
