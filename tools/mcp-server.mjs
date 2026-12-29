#!/usr/bin/env node
// Serveur MCP (stdio) de Winterlight : branche Claude, Cursor, LM Studio ou tout client MCP aux scènes.
//   claude mcp add winterlight -- node /chemin/vers/tools/mcp-server.mjs
// Éditeur ouvert (npm run editor) : les modifications s'y voient en direct. Sinon : écriture dans content/.
import { createInterface } from 'node:readline';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOLS, SYSTEM_PROMPT } from '../src/ai/tools.js';
import { contentDir } from './scene-files.mjs';
import { readConfig } from './ai/config.mjs';
import { runTool } from './ai/executor.mjs';
import { selectTools } from '../src/ai/packs.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const editorUrl = (process.env.WINTERLIGHT_EDITOR_URL || 'http://127.0.0.1:5174').replace(/\/+$/, '');
const state = { scene: null };
// Paquets d'outils (src/ai/packs.js) : --tools=decor,ambiance allège un petit modèle.
const packs = process.argv.find(arg => arg.startsWith('--tools='))?.slice(8) ?? process.env.WINTERLIGHT_TOOLS ?? '';
const PROTOCOLS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];

async function call(name, args) {
  // null : éditeur injoignable, l'outil s'exécute ici sur les fichiers.
  const remote = await fetch(`${editorUrl}/__editor/ai/tool`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Winterlight-Editor': '1' }, body: JSON.stringify({ name, args })
  }).then(response => (response.ok ? response.json() : null), () => null);
  if (remote) {
    if (remote.error) throw new Error(remote.error);
    return remote;
  }
  const config = await readConfig();
  return runTool(name, args, { dir: contentDir(root), config, state, approve: () => Promise.resolve(config.allowPython) });
}

async function handle({ method, params = {} }) {
  switch (method) {
    case 'initialize': return {
      protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS.at(-1),
      capabilities: { tools: {} }, serverInfo: { name: 'winterlight', version: '1.0.0' }, instructions: SYSTEM_PROMPT
    };
    case 'ping': return {};
    case 'tools/list': return { tools: selectTools(TOOLS, packs) };
    case 'tools/call': {
      try {
        const result = await call(params.name, params.arguments ?? {});
        return { content: [{ type: 'text', text: result.text }, ...(result.images ?? []).map(image => ({ type: 'image', data: image.data, mimeType: image.mime }))] };
      } catch (error) { return { content: [{ type: 'text', text: `Erreur : ${error.message}` }], isError: true }; }
    }
    default: throw Object.assign(new Error(`Méthode inconnue : ${method}`), { code: -32601 });
  }
}

const reply = message => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
// Les appels sont traités l'un après l'autre : deux modifications d'une même scène ne se croisent pas.
let queue = Promise.resolve();
createInterface({ input: process.stdin }).on('line', line => {
  if (!line.trim()) return;
  let message;
  try { message = JSON.parse(line); } catch { reply({ id: null, error: { code: -32700, message: 'JSON invalide.' } }); return; }
  if (message.id === undefined || !message.method) return; // notification ou réponse
  queue = queue.then(() => handle(message).then(result => reply({ id: message.id, result }),
    error => reply({ id: message.id, error: { code: error.code ?? -32603, message: error.message } })));
});
