// Routes /__editor/ai/* du serveur de l'éditeur : discussion, réglages, modèles, et le lien avec la
// page ouverte (flux SSE vers le navigateur, réponses par POST).
import { createAgent } from './agent.mjs';
import { activeProvider, publicConfig, readConfig, writeConfig } from './config.mjs';
import { deleteModel, listModels, loadModel, pullModel, startLmStudio, unloadModel } from './models.mjs';
import { blenderStatus } from './blender.mjs';
import { browseAssets, useAsset } from './assets.mjs';
import { photoAsker, runTool, recolor } from './executor.mjs';
import { samAvailable, samDetect } from './sam.mjs';
import { parseJson, QUESTIONS, READERS, runSurvey } from '../../src/ai/survey.js';

const MAX_BODY = 48 * 1024 * 1024;
const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('Requête trop volumineuse.'), { status: 413 })); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (error) { reject(Object.assign(error, { status: 400 })); } });
    req.on('error', reject);
  });
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

// Page de l'éditeur ouverte : la plus récemment connectée exécute les demandes.
export function createBridge({ timeout = 240_000 } = {}) {
  const clients = new Set(), waiting = new Map();
  let serial = 0;
  const write = (res, payload) => res.write(`data: ${JSON.stringify(payload)}\n\n`);
  return {
    // Page rechargée ou fermée : ses demandes en attente échouent tout de suite.
    add(res) {
      clients.add(res);
      return () => {
        clients.delete(res);
        for (const [id, entry] of waiting) {
          if (entry.target !== res) continue;
          waiting.delete(id);
          clearTimeout(entry.timer);
          entry.reject(new Error('L’éditeur a été rechargé ou fermé pendant l’opération : vérifiez avec get_scene puis réessayez.'));
        }
      };
    },
    connected: () => clients.size > 0,
    broadcast(event) { for (const res of clients) write(res, { type: 'chat', event }); },
    call(action, args = {}) {
      const target = [...clients].at(-1);
      if (!target) return Promise.reject(new Error('Éditeur fermé.'));
      const id = `demande-${++serial}`;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { waiting.delete(id); reject(new Error('L’éditeur ne répond pas.')); }, timeout);
        waiting.set(id, { resolve, reject, timer, target });
        write(target, { type: 'request', id, action, args });
      });
    },
    reply(id, result, error) {
      const entry = waiting.get(id);
      if (!entry) return;
      waiting.delete(id);
      clearTimeout(entry.timer);
      if (error) entry.reject(new Error(error)); else entry.resolve(result ?? {});
    }
  };
}

export function createAiMiddleware({ dir, deps } = {}) {
  const bridge = createBridge();
  // Historique rejoué à la reconnexion (sans les fragments de texte en cours).
  let history = [], draft = '';
  const emit = event => {
    if (event.type === 'delta') draft += event.text;
    else if (event.type !== 'progress') {
      if (event.type === 'assistant_end') { if (draft) history.push({ type: 'assistant', text: draft }); draft = ''; }
      else if (event.type !== 'done') history.push(event);
      if (history.length > 400) history = history.slice(-400);
    }
    bridge.broadcast(event);
  };
  const agent = createAgent({ dir, readConfig, bridge, emit, deps });
  const toolState = { scene: null };
  let pull = null, tracing = null;

  async function route(req, res, path) {
    if (req.method === 'GET' && path === 'events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ type: 'hello', history, busy: agent.busy })}\n\n`);
      const remove = bridge.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
      res.on('close', () => { clearInterval(ping); remove(); });
      return;
    }
    if (req.method === 'GET' && path === 'config') { send(res, 200, publicConfig(await readConfig())); return; }
    if (req.method === 'GET' && path === 'models') { send(res, 200, (await listModels(activeProvider(await readConfig()))).filter(model => model.vision !== false)); return; }
    if (req.method === 'GET' && path === 'blender') { send(res, 200, await blenderStatus((await readConfig()).blenderPath)); return; }
    if (req.method === 'GET' && path === 'context') { send(res, 200, await agent.context()); return; }
    if (req.method === 'GET' && path === 'assets') {
      const params = new URL(req.url, 'http://localhost').searchParams;
      send(res, 200, await browseAssets(dir, { query: (params.get('query') ?? '').slice(0, 100), source: params.get('source') || undefined,
        license: ['libre', 'all'].includes(params.get('license')) ? params.get('license') : 'compatible',
        offset: Math.max(0, Number(params.get('offset')) || 0), libraries: (await readConfig()).assetLibraries }));
      return;
    }
    if (req.method === 'GET' && path === 'trace') { send(res, 200, { sam: samAvailable() }); return; }
    const body = await readJson(req);
    // Menu « Modèles en ligne » : téléchargement demandé par l'utilisateur.
    if (path === 'assets') { send(res, 200, await useAsset(dir, String(body.id), { libraries: (await readConfig()).assetLibraries })); return; }
    if (path === 'reply') { bridge.reply(body.id, body.result, body.error); send(res, 200, {}); return; }
    if (path === 'config') { send(res, 200, publicConfig(await writeConfig(body))); return; }
    if (path === 'chat') {
      if (agent.busy) { send(res, 409, { error: 'L’assistant travaille déjà.' }); return; }
      const images = (body.images ?? []).filter(image => /^image\/(jpeg|png|webp)$/.test(image?.mime) && typeof image.data === 'string').slice(0, 4);
      agent.send(String(body.text ?? '').slice(0, 20_000), images, String(body.context ?? '').slice(0, 8000));
      send(res, 202, {});
      return;
    }
    if (path === 'compact') { send(res, 200, await agent.compactNow()); return; }
    if (path === 'stop') { agent.stop(); pull?.abort(); tracing?.abort(); send(res, 200, {}); return; }
    if (path === 'reset') { agent.reset(); history = []; draft = ''; send(res, 200, {}); return; }
    if (path === 'approval') { agent.answer(body.id, body.answer ?? body.allowed); approvals.get(body.id)?.(!!body.allowed); approvals.delete(body.id); send(res, 200, {}); return; }
    if (path === 'models') {
      const config = await readConfig(), provider = activeProvider(config);
      if (body.action === 'load') await loadModel(provider, body.model, config.contextTokens);
      else if (body.action === 'unload') await unloadModel(provider, body.model);
      else if (body.action === 'delete') await deleteModel(provider, body.model);
      else if (body.action === 'start') await startLmStudio();
      else if (body.action === 'pull') {
        if (pull) { send(res, 409, { error: 'Un téléchargement est déjà en cours.' }); return; }
        pull = new AbortController();
        pullModel(provider, String(body.model), progress => bridge.broadcast({ type: 'pull', model: body.model, ...progress }), pull.signal)
          .then(() => bridge.broadcast({ type: 'pull', model: body.model, finished: true }))
          .catch(error => bridge.broadcast({ type: 'pull', model: body.model, finished: true, error: error.message }))
          .finally(() => { pull = null; });
      } else { send(res, 400, { error: 'Action inconnue.' }); return; }
      send(res, 200, {});
      return;
    }
    // Atelier de tracé : « roofs » et « detect » interrogent le modèle ; « build » construit sans lui.
    if (path === 'trace') {
      const reference = body.reference;
      if (!/^image\/(jpeg|png|webp)$/.test(reference?.mime) || typeof reference.data !== 'string') { send(res, 400, { error: 'Photo manquante.' }); return; }
      if (agent.busy || tracing) { send(res, 409, { error: 'L’assistant travaille déjà.' }); return; }
      tracing = new AbortController();
      try {
        const ctx = { dir, config: await readConfig(), bridge, emit, signal: tracing.signal, state: { scene: null, reference } };
        const note = text => emit({ type: 'status', text: `Atelier de tracé : ${text}` });
        if (body.action === 'sam') send(res, 200, { found: await samDetect(reference, tracing.signal) });
        else if (body.action === 'detect') send(res, 200, { plan: await runSurvey(photoAsker(ctx, reference, bridge), note) });
        else if (body.action === 'roofs') {
          const roofs = READERS.roofs(parseJson(await photoAsker(ctx, reference, bridge)(QUESTIONS.roofs)));
          send(res, 200, { plan: { roofs } });
        } else if (body.action === 'build' && body.plan) {
          const done = await runTool('survey', { plan: body.plan }, ctx);
          // Le rendu seul, au cadrage de la photo, pour la comparaison.
          const scene = (await bridge.call('state')).scene;
          const image = await bridge.call('screenshot', { scene, aspect: body.aspect });
          send(res, 200, { text: done.text, image: { mime: image.mime, data: image.data } });
        } else if (body.action === 'light' && Number.isFinite(body.exposure)) {
          await runTool('set_scene_settings', { settings: { exposure: Math.max(.3, Math.min(2.5, body.exposure)), ...(['blueHour', 'dusk', 'night'].includes(body.sky) ? { skyMood: body.sky } : {}) } }, ctx);
          const scene = (await bridge.call('state')).scene;
          const image = await bridge.call('screenshot', { scene, aspect: body.aspect });
          send(res, 200, { image: { mime: image.mime, data: image.data } });
        } else if (body.action === 'recolor' && body.photo && body.render && body.element) {
          const pixels = image => ({ width: image.width, height: image.height, data: Buffer.from(image.data, 'base64') });
          const made = await recolor(ctx, pixels(body.photo), pixels(body.render));
          if (!made) send(res, 409, { error: 'Construis d’abord la scène.' });
          else {
            await runTool('update_elements', { updates: [{ id: body.element, model: made.path }] }, ctx);
            const scene = (await bridge.call('state')).scene;
            const image = await bridge.call('screenshot', { scene, aspect: body.aspect });
            send(res, 200, { model: made.path, image: { mime: image.mime, data: image.data } });
          }
        } else send(res, 400, { error: 'Action inconnue.' });
      } finally { tracing = null; }
      return;
    }
    // Outil appelé par le serveur MCP (autre processus) : même exécution, montré dans le panneau.
    if (path === 'tool') {
      const id = `mcp-${Date.now()}`;
      // Photo de référence jointe par l'appelant : draw et measure en ont besoin.
      if (body.reference?.data) Object.assign(toolState, { reference: body.reference, staged: true, pipeline: null, drawing: null, built: {} });
      emit({ type: 'tool', id, name: body.name, args: body.args, source: 'MCP' });
      try {
        const result = await runTool(body.name, body.args, { dir, config: await readConfig(), bridge, state: toolState, approve: askPanel });
        emit({ type: 'tool_result', id, ok: true, text: result.text.slice(0, 2000), image: result.images?.[0] });
        send(res, 200, result);
      } catch (error) {
        emit({ type: 'tool_result', id, ok: false, text: error.message });
        send(res, 200, { error: error.message });
      }
      return;
    }
    send(res, 404, { error: 'Ressource inconnue.' });
  }

  // Autorisations demandées pour un client MCP.
  const approvals = new Map();
  function askPanel(title, detail) {
    if (!bridge.connected()) return Promise.resolve(true);
    const id = `mcp-autorisation-${Date.now()}`;
    return new Promise(resolve => { approvals.set(id, resolve); emit({ type: 'approval', id, title, detail }); });
  }

  return async function aiMiddleware(req, res, next) {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith('/__editor/ai/')) { next(); return; }
    // Hôte local exigé (réassociation DNS) ; écritures : en-tête de l'éditeur et origine locale.
    const origin = req.headers.origin;
    const trusted = LOCAL.test(req.headers.host ?? '') && (req.method === 'GET'
      || (req.headers['x-winterlight-editor'] === '1' && (!origin || LOCAL.test(origin.replace(/^https?:\/\//, '')))));
    if (!trusted) { send(res, 403, { error: 'Requête refusée.' }); return; }
    try { await route(req, res, url.pathname.slice('/__editor/ai/'.length)); }
    catch (error) { if (!res.headersSent) send(res, error.status || 500, { error: error.message }); }
  };
}
