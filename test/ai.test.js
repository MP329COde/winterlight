import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyOperation, describeScene } from '../src/ai/scene-ops.js';
import { compactMessages, contextBreakdown, splitForSummary } from '../src/ai/context.js';
import { createSceneData } from '../src/scene-data.js';
import { runTool } from '../tools/ai/executor.mjs';
import { activeProvider, publicConfig, writeConfig } from '../tools/ai/config.mjs';
import { callsFromText, chat } from '../tools/ai/providers.mjs';
import { createAgent, systemPrompt } from '../tools/ai/agent.mjs';
import { createBridge } from '../tools/ai/routes.mjs';

const scene = () => createSceneData({ id: 'essai', label: 'Essai' });

test('opérations de scène : ajout, réglage, suppression ; l’original reste intact', () => {
  const doc = scene();
  const added = applyOperation(doc, 'add_elements', { elements: [{ type: 'tree', position: ['1', '0', '2'], scale: 2 }, { type: 'gift', position: [0, 0, 0] }] });
  assert.deepEqual(added.doc.elements[0].position, [1, 0, 2]);
  assert.deepEqual(added.doc.elements[0].scale, [2, 2, 2]);
  assert.equal(doc.elements.length, 0);
  const [tree, gift] = added.touched;
  const changed = applyOperation(added.doc, 'update_elements', { updates: [{ id: tree, params: { height: 3 } }] }).doc;
  assert.equal(describeScene(changed).elements[0].params.height, 3);
  assert.equal(applyOperation(changed, 'remove_elements', { ids: [gift] }).doc.elements.length, 1);
  assert.throws(() => applyOperation(doc, 'add_elements', { elements: [{ type: 'dragon' }] }), /Type inconnu/);
  assert.throws(() => applyOperation(changed, 'update_elements', { updates: [{ id: tree, params: { palette: 'inconnue' } }] }), /invalide/);
});

test('contexte : images et vieux résultats retirés, puis résumé, sans séparer appel et résultat', async () => {
  const image = { mime: 'image/jpeg', data: 'x' };
  const messages = [{ role: 'user', text: 'photo', images: [image], pinned: true }];
  for (let i = 0; i < 20; i++) messages.push({ role: 'assistant', text: '', calls: [{ id: `${i}`, name: 'screenshot', args: {} }] },
    { role: 'tool', id: `${i}`, name: 'screenshot', text: 'r'.repeat(2000), images: [image] });
  const [, recent] = splitForSummary(messages, 7);
  assert.notEqual(recent[0].role, 'tool');
  const result = await compactMessages(messages, { window: 8000, summarize: async () => 'résumé court' });
  assert.ok(result.compacted && result.after < result.before / 3);
  assert.match(result.messages[0].text, /résumé court/);
  assert.equal(result.messages[0].images.length, 1);
  const untouched = await compactMessages(messages.slice(0, 1), { window: 8000 });
  assert.equal(untouched.compacted, false);
});

test('appel d’outil écrit dans le texte par un petit modèle : récupéré', () => {
  const { calls, text } = callsFromText('Voici.\n<tool_call>{"name":"get_scene","arguments":{}}</tool_call>');
  assert.equal(calls[0].name, 'get_scene');
  assert.equal(text, 'Voici.');
  assert.equal(callsFromText('```json\n{"name":"rm_rf","arguments":{}}\n```').calls.length, 0);
});

test('LM Studio : la fin par limite de jetons est signalée au pilote', async () => {
  const previous = globalThis.fetch;
  globalThis.fetch = async () => new Response([
    'data: {"choices":[{"delta":{"content":"Début"},"finish_reason":null}]}',
    'data: {"choices":[{"delta":{},"finish_reason":"length"}]}',
    'data: [DONE]'
  ].join('\n\n'), { headers: { 'Content-Type': 'text/event-stream' } });
  try {
    const reply = await chat({ kind: 'openai', baseUrl: 'http://127.0.0.1:1234/v1', model: 'lfm3-omni-2b', local: true },
      { system: 'test', messages: [], tools: [], temperature: 0, maxTokens: 100 });
    assert.equal(reply.text, 'Début');
    assert.equal(reply.truncated, true);
  } finally { globalThis.fetch = previous; }
});

test('réglages : clé protégée, jamais renvoyée, effacée si l’adresse change', async () => {
  process.env.WINTERLIGHT_AI_CONFIG = join(await mkdtemp(join(tmpdir(), 'wl-ai-')), 'ai.json');
  let config = await writeConfig({ provider: 'custom', baseUrl: 'https://exemple.test/v1', apiKey: 'secret-123', model: 'm' });
  // Windows n'applique pas les droits POSIX : la protection repose sur le profil de l'utilisateur.
  if (process.platform !== 'win32') assert.equal((await stat(process.env.WINTERLIGHT_AI_CONFIG)).mode & 0o777, 0o600);
  assert.equal(activeProvider(config).apiKey, 'secret-123');
  assert.ok(!JSON.stringify(publicConfig(config)).includes('secret-123'));
  config = await writeConfig({ baseUrl: 'https://autre.test/v1' });
  assert.equal(activeProvider(config).apiKey, '');
});

test('outils sans éditeur : écriture dans le dossier de contenu, réglages contrôlés, scripts désactivés', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wl-content-'));
  const ctx = { dir, config: { allowPython: false }, state: {} };
  await runTool('create_scene', { label: 'Veillée IA' }, ctx);
  await runTool('add_elements', { elements: '[{"type":"candle","position":[0,0,0]}]' }, ctx);
  const saved = JSON.parse(await readFile(join(dir, 'scenes', 'veillee-ia.json'), 'utf8'));
  assert.equal(saved.elements.length, 1);
  await assert.rejects(runTool('set_scene_settings', { settings: { skyMood: 'midi' } }, ctx), /invalide/);
  await assert.rejects(runTool('set_scene_settings', { settings: { renderMode: 'x' } }, ctx), /inconnu/);
  await assert.rejects(runTool('blender_python', { name: 'a', code: 'x' }, ctx), /désactivés/);
  await assert.rejects(runTool('open_scene', { scene: '../../etc' }, ctx), /invalide/);
  await assert.rejects(runTool('screenshot', {}, ctx), /éditeur/);
});

test('agent : enchaîne les outils, rapporte les erreurs au modèle et s’arrête sur la réponse', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wl-content-'));
  const replies = [
    { text: '', calls: [{ id: '1', name: 'create_scene', args: { label: 'Boucle' } }, { id: '2', name: 'remove_elements', args: { ids: ['absent'] } }] },
    { text: 'Fini.', calls: [] }
  ];
  const events = [];
  const agent = createAgent({ dir, bridge: null, emit: event => events.push(event),
    readConfig: async () => ({ provider: 'ollama', models: { ollama: 'faux' }, maxSteps: 5, contextTokens: 16000, temperature: 0 }),
    deps: { chat: async () => replies.shift(), contextWindow: async () => 16000, listModels: async () => [] } });
  await agent.send('essai');
  assert.deepEqual(events.filter(e => e.type === 'tool_result').map(e => e.ok), [true, false]);
  assert.match(agent.messages.find(m => m.id === '2').text, /^Erreur/);
  assert.equal(events.at(-1).type, 'done');
});

test('agent : ne prend pas une sortie tronquée pour une réponse terminée', async () => {
  const sent = [];
  const replies = [
    { text: 'Je commence la réponse…', calls: [], truncated: true },
    { text: 'Terminé.', calls: [], truncated: false }
  ];
  const agent = createAgent({ dir: tmpdir(), bridge: null, readConfig: async () => ({ provider: 'ollama', models: { ollama: 'faux' }, maxSteps: 5, contextTokens: 16000, verify: false }),
    emit: () => {}, deps: { chat: async (provider, options) => { sent.push(options.messages.map(message => ({ ...message }))); return replies.shift(); }, contextWindow: async () => 16000, listModels: async () => [] } });
  await agent.send('essai');
  assert.equal(sent.length, 2);
  assert.match(sent[1].at(-1).text, /Réponse tronquée/);
  assert.equal(sent[1].at(-2).text, 'Je commence la réponse…');
});

test('lien avec l’éditeur : une page fermée fait échouer la demande sans attendre', async () => {
  const bridge = createBridge();
  const remove = bridge.add({ write() {} });
  const pending = bridge.call('state');
  remove();
  await assert.rejects(pending, /rechargé ou fermé/);
});

test('contexte : répartition par nature et seuil de compression réglable', async () => {
  const messages = [{ role: 'user', text: 'a'.repeat(3500), images: [{ mime: 'image/jpeg', data: 'x' }] }, { role: 'tool', id: '1', name: 'get_scene', text: 'b'.repeat(700) }];
  const parts = contextBreakdown(messages, { system: 'c'.repeat(350), tools: 100 });
  assert.equal(parts.system, 100);
  assert.equal(parts.images, 1200);
  assert.ok(parts.chat > 1000 && parts.results > 200);
  assert.equal(parts.total, parts.system + parts.tools + parts.chat + parts.results + parts.images);
  assert.equal((await compactMessages(messages, { window: 16000 })).compacted, false);
  assert.ok((await compactMessages([...messages, ...messages, ...messages, ...messages, ...messages], { window: 8000, threshold: .3, keepImages: 0, keepRecent: 2 })).compacted);
});

test('agent : réglages bornés, consignes ajoutées et refus d’une modification', async () => {
  process.env.WINTERLIGHT_AI_CONFIG = join(await mkdtemp(join(tmpdir(), 'wl-ai-')), 'ai.json');
  const config = await writeConfig({ compactAt: 500, keepImages: -3, replyStyle: 'inconnu', confirm: 'always', instructions: 'Palette rouge.' });
  assert.deepEqual([config.compactAt, config.keepImages, config.replyStyle], [95, 0, 'brief']);
  assert.match(systemPrompt(config), /Palette rouge/);
  const events = [], sent = [];
  const replies = [{ text: '', calls: [{ id: '1', name: 'add_elements', args: { elements: [] } }] }, { text: 'Bien.', calls: [] }];
  const agent = createAgent({ dir: tmpdir(), bridge: null, readConfig: async () => ({ ...config, maxSteps: 5 }),
    emit: event => { events.push(event); if (event.type === 'approval') queueMicrotask(() => agent.answer(event.id, false)); },
    deps: { chat: async (provider, options) => { sent.push(options); return replies.shift(); }, contextWindow: async () => 16000, listModels: async () => [] } });
  await agent.send('essai', [], 'Scène ouverte : essai');
  assert.match(sent[0].messages[0].text, /État actuel de l’éditeur/);
  assert.match(events.find(e => e.type === 'tool_result').text, /refusé/);
});
