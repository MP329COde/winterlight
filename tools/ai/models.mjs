// Gestion des modèles : liste, capacités, téléchargement, chargement et suppression (Ollama, LM Studio),
// liste des modèles des API distantes.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

async function json(url, { method = 'GET', body, headers = {}, timeout = 15_000 } = {}) {
  let response;
  try {
    response = await fetch(url, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeout) });
  } catch { throw Object.assign(new Error(`Serveur injoignable : ${url}`), { status: 502 }); }
  const text = await response.text();
  if (!response.ok) throw Object.assign(new Error(`Erreur ${response.status} : ${text.slice(0, 300)}`), { status: 502 });
  try { return JSON.parse(text || '{}'); } catch { return {}; }
}

const root = provider => provider.baseUrl.replace(/\/(api\/)?v1$/, '');
const authHeaders = provider => !provider.apiKey ? {} : provider.kind === 'anthropic'
  ? { 'x-api-key': provider.apiKey, 'anthropic-version': '2023-06-01' } : { Authorization: `Bearer ${provider.apiKey}` };

async function ollamaShow(provider, model) {
  const info = await json(`${root(provider)}/api/show`, { method: 'POST', body: { model } });
  const context = Object.entries(info.model_info ?? {}).find(([key]) => key.endsWith('.context_length'))?.[1];
  return { capabilities: info.capabilities ?? [], maxContext: context ?? null };
}

export async function listModels(provider) {
  if (provider.id === 'ollama') {
    const [tags, running] = await Promise.all([json(`${root(provider)}/api/tags`), json(`${root(provider)}/api/ps`).catch(() => ({}))]);
    const loaded = new Set((running.models ?? []).map(item => item.name));
    return Promise.all((tags.models ?? []).map(async item => {
      const show = await ollamaShow(provider, item.name).catch(() => ({ capabilities: [] }));
      return { id: item.name, size: item.size, loaded: loaded.has(item.name), maxContext: show.maxContext,
        vision: show.capabilities.includes('vision'), tools: show.capabilities.includes('tools') };
    }));
  }
  if (provider.id === 'lmstudio') {
    const data = await json(`${root(provider)}/api/v1/models`);
    return (data.models ?? []).filter(item => item.type !== 'embedding').map(item => ({
      id: item.key, label: item.display_name, size: item.size_bytes, loaded: !!item.loaded_instances?.length,
      instances: item.loaded_instances?.map(i => i.id) ?? [], loadedContext: item.loaded_instances?.[0]?.config?.context_length ?? null,
      maxContext: item.max_context_length, vision: !!item.capabilities?.vision, tools: !!item.capabilities?.trained_for_tool_use
    }));
  }
  const data = await json(`${provider.baseUrl}/models?limit=100`, { headers: authHeaders(provider) });
  return (data.data ?? []).map(item => ({ id: item.id, label: item.display_name, maxContext: item.max_input_tokens ?? item.context_length ?? null }));
}

// Taille de contexte réellement utilisable avec ce modèle.
export async function contextWindow(provider, config) {
  if (provider.id === 'ollama') {
    const { maxContext } = await ollamaShow(provider, provider.model).catch(() => ({}));
    return Math.min(config.contextTokens, maxContext || config.contextTokens);
  }
  if (provider.id === 'lmstudio') {
    const model = (await listModels(provider).catch(() => [])).find(item => item.id === provider.model);
    if (model && !model.loaded) await loadModel(provider, model.id, config.contextTokens).catch(() => {});
    return model?.loadedContext ?? Math.min(config.contextTokens, model?.maxContext || config.contextTokens);
  }
  // API compatible inconnue : la taille choisie fait foi ; Anthropic et OpenAI acceptent au moins 100 k.
  return provider.id === 'custom' ? config.contextTokens : Math.max(config.contextTokens, 100_000);
}

const need = (provider, ids, action) => {
  if (!ids.includes(provider.id)) throw Object.assign(new Error(`${action} n’est pas possible avec ${provider.label}.`), { status: 400 });
};

export async function loadModel(provider, model, contextTokens) {
  need(provider, ['ollama', 'lmstudio'], 'Charger un modèle');
  if (provider.id === 'ollama') await json(`${root(provider)}/api/generate`, { method: 'POST', body: { model, keep_alive: '30m', options: { num_ctx: contextTokens } }, timeout: 600_000 });
  else await json(`${root(provider)}/api/v1/models/load`, { method: 'POST', body: { model, context_length: contextTokens }, timeout: 600_000 });
}

export async function unloadModel(provider, model) {
  need(provider, ['ollama', 'lmstudio'], 'Décharger un modèle');
  if (provider.id === 'ollama') { await json(`${root(provider)}/api/generate`, { method: 'POST', body: { model, keep_alive: 0 } }); return; }
  const found = (await listModels(provider)).find(item => item.id === model);
  for (const instance of found?.instances ?? []) await json(`${root(provider)}/api/v1/models/unload`, { method: 'POST', body: { instance_id: instance } });
}

export async function deleteModel(provider, model) {
  need(provider, ['ollama'], 'Supprimer un modèle');
  await json(`${root(provider)}/api/delete`, { method: 'DELETE', body: { model } });
}

// Téléchargement ; onProgress({ status, completed, total }).
export async function pullModel(provider, model, onProgress, signal) {
  need(provider, ['ollama', 'lmstudio'], 'Télécharger un modèle');
  if (provider.id === 'ollama') {
    const response = await fetch(`${root(provider)}/api/pull`, { method: 'POST', signal, body: JSON.stringify({ model, stream: true }) });
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const parts = buffer.split('\n'); buffer = parts.pop();
      for (const line of parts.filter(Boolean)) {
        const event = JSON.parse(line);
        if (event.error) throw new Error(event.error);
        onProgress(event);
      }
    }
    return;
  }
  const job = await json(`${root(provider)}/api/v1/models/download`, { method: 'POST', body: { model } });
  onProgress({ status: job.status === 'already_downloaded' ? 'déjà téléchargé' : 'téléchargement lancé dans LM Studio' });
}

export function startLmStudio() {
  const local = join(homedir(), '.lmstudio', 'bin', 'lms');
  return new Promise((resolve, reject) => execFile(existsSync(local) ? local : 'lms', ['server', 'start'], { timeout: 60_000 },
    (error, stdout, stderr) => error ? reject(new Error(`Impossible de démarrer LM Studio : ${stderr || error.message}`)) : resolve((stdout + stderr).trim())));
}
