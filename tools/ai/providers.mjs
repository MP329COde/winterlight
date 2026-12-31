// Un seul appel « chat » avec outils pour trois protocoles : Ollama natif (seul à permettre de fixer la
// taille du contexte), compatible OpenAI (LM Studio, OpenAI, autres) et Messages d'Anthropic. Toujours en flux.
import { TOOL_NAMES } from '../../src/ai/tools.js';

async function request(provider, path, body, { signal, headers = {} } = {}) {
  if (!provider.baseUrl) throw new Error('Adresse de l’API manquante (réglages de l’assistant).');
  let response;
  try {
    response = await fetch(`${provider.baseUrl}${path}`, {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body)
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(`${provider.label} injoignable sur ${provider.baseUrl}${provider.local ? ' : le serveur local est-il démarré ?' : ''}`);
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    const error = new Error(`${provider.label} : erreur ${response.status} ${text.slice(0, 500)}`);
    error.status = response.status;
    throw error;
  }
  return response;
}

async function* lines(response) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const parts = buffer.split('\n');
    buffer = parts.pop();
    yield* parts.map(line => line.trim()).filter(Boolean);
  }
  if (buffer.trim()) yield buffer.trim();
}
async function* sse(response) {
  for await (const line of lines(response)) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (data && data !== '[DONE]') yield JSON.parse(data);
  }
}

const parseArgs = text => {
  if (text && typeof text === 'object') return text;
  try { return JSON.parse(text || '{}'); } catch { return { __invalid: String(text).slice(0, 500) }; }
};

// Certains petits modèles écrivent l'appel d'outil dans le texte au lieu d'utiliser le champ prévu.
export function callsFromText(text) {
  const calls = [];
  const rest = String(text).replace(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>|```(?:json|tool_call)?\s*(\{[\s\S]*?\})\s*```/g, (match, tagged, fenced) => {
    try {
      const value = JSON.parse(tagged ?? fenced);
      if (!TOOL_NAMES.has(value.name)) return match;
      calls.push({ id: `texte-${calls.length}`, name: value.name, args: parseArgs(value.arguments ?? value.parameters ?? {}) });
      return '';
    } catch { return match; }
  });
  return { calls, text: rest.trim() };
}

const dataUrl = image => `data:${image.mime};base64,${image.data}`;

function openaiMessages(system, messages) {
  const out = [{ role: 'system', content: system }];
  let pending = [];
  const flush = () => {
    if (!pending.length) return;
    out.push({ role: 'user', content: [{ type: 'text', text: 'Image renvoyée par l’outil :' }, ...pending.map(image => ({ type: 'image_url', image_url: { url: dataUrl(image) } }))] });
    pending = [];
  };
  for (const message of messages) {
    if (message.role === 'tool') {
      out.push({ role: 'tool', tool_call_id: message.id, content: message.text });
      pending.push(...(message.images ?? []));
      continue;
    }
    flush();
    if (message.role === 'assistant') {
      out.push({ role: 'assistant', content: message.text || null,
        ...(message.calls?.length ? { tool_calls: message.calls.map(call => ({ id: call.id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.args) } })) } : {}) });
    } else out.push({ role: 'user', content: message.images?.length
      ? [{ type: 'text', text: message.text }, ...message.images.map(image => ({ type: 'image_url', image_url: { url: dataUrl(image) } }))]
      : message.text });
  }
  flush();
  return out;
}

async function openaiChat(provider, { system, messages, tools, temperature, reasoning, maxTokens, signal, onText, onProgress }) {
  const response = await request(provider, '/chat/completions', {
    model: provider.model, stream: true, stream_options: { include_usage: true }, messages: openaiMessages(system, messages),
    ...(tools?.length ? { tools: tools.map(tool => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.inputSchema } })) } : {}),
    // Réflexion courte : en « high », un modèle local réfléchit une minute avant chaque action.
    ...(provider.local ? { temperature, reasoning_effort: reasoning ?? 'low', ...(maxTokens ? { max_tokens: maxTokens } : {}) } : {})
  }, { signal, headers: provider.apiKey ? { Authorization: `Bearer ${provider.apiKey}` } : {} });
  let text = '', usage = null, thought = 0, reported = 0, thinking = '', finishReason = null;
  const calls = [];
  // Avancement pendant les longs silences, au plus toutes les 500 ms.
  const progress = (kind, size, name, tail) => { if (Date.now() - reported > 500) { reported = Date.now(); onProgress?.(kind, size, name, tail); } };
  for await (const event of sse(response)) {
    if (event.error) throw new Error(`${provider.label} : ${event.error.message ?? JSON.stringify(event.error)}`);
    if (event.usage) usage = { input: event.usage.prompt_tokens, output: event.usage.completion_tokens };
    finishReason = event.choices?.[0]?.finish_reason ?? finishReason;
    const delta = event.choices?.[0]?.delta;
    if (delta?.content) { text += delta.content; onText?.(delta.content); }
    const reasoning = delta?.reasoning_content ?? delta?.reasoning;
    if (reasoning) { thinking += reasoning; thought += reasoning.length; progress('thinking', thought, undefined, thinking.slice(-1200)); }
    for (const part of delta?.tool_calls ?? []) {
      const call = calls[part.index ?? 0] ??= { id: '', name: '', raw: '' };
      if (part.id) call.id = part.id;
      if (part.function?.name) call.name = part.function.name;
      call.raw += part.function?.arguments ?? '';
      progress('call', call.raw.length, call.name);
    }
  }
  return { text, usage, reasoning: thinking, truncated: finishReason === 'length' || finishReason === 'max_tokens',
    calls: calls.filter(Boolean).map((call, i) => ({ id: call.id || `appel-${Date.now()}-${i}`, name: call.name, args: parseArgs(call.raw) })) };
}

async function ollamaChat(provider, { system, messages, tools, temperature, contextTokens, maxTokens, signal, onText }) {
  const converted = [{ role: 'system', content: system }];
  for (const message of messages) {
    const images = message.images?.map(image => image.data);
    if (message.role === 'tool') {
      converted.push({ role: 'tool', tool_name: message.name, content: message.text });
      if (images?.length) converted.push({ role: 'user', content: 'Image renvoyée par l’outil.', images });
    } else converted.push({ role: message.role, content: message.text ?? '', ...(images?.length ? { images } : {}),
      ...(message.calls?.length ? { tool_calls: message.calls.map(call => ({ function: { name: call.name, arguments: call.args } })) } : {}) });
  }
  const response = await request(provider, '/api/chat', {
    model: provider.model, stream: true, messages: converted, keep_alive: '15m',
    ...(tools?.length ? { tools: tools.map(tool => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.inputSchema } })) } : {}),
    options: { num_ctx: contextTokens, temperature, ...(maxTokens ? { num_predict: maxTokens } : {}) }
  }, { signal });
  let text = '', usage = null, truncated = false;
  const calls = [];
  for await (const line of lines(response)) {
    const event = JSON.parse(line);
    if (event.error) throw new Error(`Ollama : ${event.error}`);
    if (event.message?.content) { text += event.message.content; onText?.(event.message.content); }
    for (const call of event.message?.tool_calls ?? []) calls.push({ id: `ollama-${Date.now()}-${calls.length}`, name: call.function.name, args: parseArgs(call.function.arguments) });
    if (event.done) {
      usage = { input: event.prompt_eval_count, output: event.eval_count };
      truncated = event.done_reason === 'length' || event.done_reason === 'max_tokens';
    }
  }
  return { text, usage, calls, truncated };
}

function anthropicMessages(messages) {
  const out = [];
  const image = item => ({ type: 'image', source: { type: 'base64', media_type: item.mime, data: item.data } });
  for (const message of messages) {
    if (message.role === 'assistant') {
      // Blocs d'origine rejoués tels quels (les blocs de réflexion signés doivent rester intacts).
      const content = message.raw ?? [
        ...(message.text ? [{ type: 'text', text: message.text }] : []),
        ...(message.calls ?? []).map(call => ({ type: 'tool_use', id: call.id, name: call.name, input: call.args }))
      ];
      out.push({ role: 'assistant', content: content.length ? content : [{ type: 'text', text: '…' }] });
      continue;
    }
    const blocks = message.role === 'tool'
      ? [{ type: 'tool_result', tool_use_id: message.id, content: [{ type: 'text', text: message.text || 'ok' }, ...(message.images ?? []).map(image)] }]
      : [...(message.images ?? []).map(image), { type: 'text', text: message.text || '…' }];
    // Résultats d'outils d'un même tour : un seul message.
    const last = out.at(-1);
    if (last?.role === 'user') last.content.push(...blocks); else out.push({ role: 'user', content: blocks });
  }
  return out;
}

async function anthropicChat(provider, { system, messages, tools, maxTokens, signal, onText }) {
  if (!provider.apiKey) throw new Error('Clé d’API Anthropic manquante (réglages de l’assistant).');
  const response = await request(provider, '/messages', {
    model: provider.model, max_tokens: maxTokens || 8192, stream: true, system, messages: anthropicMessages(messages),
    cache_control: { type: 'ephemeral' },
    ...(tools?.length ? { tools: tools.map(tool => ({ name: tool.name, description: tool.description, input_schema: tool.inputSchema })) } : {})
  }, { signal, headers: { 'x-api-key': provider.apiKey, 'anthropic-version': '2023-06-01' } });
  const blocks = [];
  const usage = { input: 0, output: 0 };
  let stop = null;
  for await (const event of sse(response)) {
    if (event.type === 'error') throw new Error(`Anthropic : ${event.error?.message}`);
    if (event.type === 'message_start') {
      const u = event.message.usage ?? {};
      usage.input = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    }
    if (event.type === 'content_block_start') blocks[event.index] = { ...event.content_block, ...(event.content_block.type === 'tool_use' ? { raw: '' } : {}) };
    if (event.type === 'content_block_delta') {
      const block = blocks[event.index], delta = event.delta;
      if (delta.type === 'text_delta') { block.text += delta.text; onText?.(delta.text); }
      if (delta.type === 'input_json_delta') block.raw += delta.partial_json;
      if (delta.type === 'thinking_delta') block.thinking += delta.thinking;
      if (delta.type === 'signature_delta') block.signature = (block.signature ?? '') + delta.signature;
    }
    if (event.type === 'message_delta') { stop = event.delta.stop_reason ?? stop; usage.output = event.usage?.output_tokens ?? usage.output; }
  }
  if (stop === 'refusal') throw new Error('Le modèle a refusé de répondre à cette demande.');
  const raw = blocks.filter(Boolean).map(({ raw: json, ...block }) => (block.type === 'tool_use' ? { ...block, input: parseArgs(json) } : block));
  return { text: raw.filter(b => b.type === 'text').map(b => b.text).join(''), usage, raw, truncated: stop === 'max_tokens',
    calls: raw.filter(b => b.type === 'tool_use').map(b => ({ id: b.id, name: b.name, args: b.input })) };
}

const KINDS = { openai: openaiChat, ollama: ollamaChat, anthropic: anthropicChat };

export async function chat(provider, options) {
  if (!provider.model) throw new Error('Aucun modèle choisi (réglages de l’assistant).');
  const result = await KINDS[provider.kind](provider, options);
  if (!result.calls.length && options.tools?.length) {
    const recovered = callsFromText(result.text);
    if (recovered.calls.length) return { ...result, ...recovered, raw: undefined };
  }
  return result;
}
