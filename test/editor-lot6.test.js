import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TOOLS } from '../src/ai/tools.js';
import { selectTools, TOOL_PACKS } from '../src/ai/packs.js';
import { namedElements, toolsFor } from '../src/ai/profiles.js';
import { inFrame, sceneBudget, verifyElements } from '../src/ai/verify.js';
import { runTool } from '../tools/ai/executor.mjs';
import { readScene } from '../tools/scene-files.mjs';

test('les paquets ne citent que des outils existants et allègent la liste', () => {
  const names = new Set(TOOLS.map(tool => tool.name));
  for (const pack of Object.values(TOOL_PACKS)) for (const name of pack) assert.ok(names.has(name), name);
  assert.equal(selectTools(TOOLS, '').length, TOOLS.length);
  assert.ok(selectTools(TOOLS, 'versions').length < 15);
});

test('le contrôle après action signale l’enterré et le hors cadre', () => {
  const camera = { position: [0, 1.5, 6], target: [0, 1, 0], fov: 40 };
  assert.equal(inFrame([0, 0, 0], camera), true);
  assert.equal(inFrame([30, 0, 0], camera), false);
  const element = { id: 'a', type: 'gift', position: [30, -1, 0], params: {} };
  assert.match(verifyElements({ camera, elements: [element] }, ['a']), /sous le sol.*hors du cadre/);
  assert.match(sceneBudget({ elements: [element] }), /léger/);
});

test('version, couleur, météo, placement et retour, sur les fichiers', async () => {
  const root = await mkdtemp(join(tmpdir(), 'wl-outils-')), dir = join(root, 'content');
  const ctx = { dir, config: {}, state: {}, approve: () => Promise.resolve(false) };
  try {
    await runTool('create_scene', { label: 'essai' }, ctx);
    await runTool('add_elements', { elements: [{ type: 'candle', position: [0, 0, 0] }, { type: 'candle', position: [0, 0, 0] }] }, ctx);
    const ids = (await readScene(dir, 'essai')).elements.map(item => item.id);
    await runTool('save_version', {}, ctx);
    await runTool('set_color', { ids, color: '#aa0000' }, ctx);
    await runTool('set_weather', { preset: 'storm' }, ctx);
    await runTool('place_free', { ids: [ids[1]] }, ctx);
    let doc = await readScene(dir, 'essai');
    assert.equal(doc.elements[0].params.wax, '#aa0000');
    assert.equal(doc.settings.snowStyle, 'blizzard');
    assert.notDeepEqual(doc.elements[0].position, doc.elements[1].position);
    await runTool('restore_version', {}, ctx);
    doc = await readScene(dir, 'essai');
    assert.notEqual(doc.elements[0].params.wax, '#aa0000');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('un petit modèle ne reçoit que de quoi faire la retouche, et la position des objets cités', () => {
  const small = toolsFor(TOOLS, { intent: 'targeted', compact: true, request: 'Ajoute une bougie sur la table basse.' });
  assert.ok(JSON.stringify(small).length < 7000, String(JSON.stringify(small).length));
  assert.ok(toolsFor(TOOLS, { intent: 'targeted', compact: true, request: 'ajoute une guirlande' }).some(tool => tool.name === 'garland'));
  const list = [{ id: 'table-a-manger-1-plateau' }, { id: 'table-basse-1-plateau' }, { id: 'mur-1' }];
  assert.equal(namedElements('Ajoute une bougie sur la table basse.', list)[0].id, 'table-basse-1-plateau');
});
