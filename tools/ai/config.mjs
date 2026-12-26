// Réglages de l'IA, hors du dépôt (clés d'API : fichier lisible par son seul propriétaire).
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const PROVIDERS = {
  ollama: { label: 'Ollama (local)', kind: 'ollama', baseUrl: 'http://127.0.0.1:11434', local: true },
  lmstudio: { label: 'LM Studio (local)', kind: 'openai', baseUrl: 'http://127.0.0.1:1234/v1', local: true },
  anthropic: { label: 'API Anthropic', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', env: 'ANTHROPIC_API_KEY' },
  openai: { label: 'API OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', env: 'OPENAI_API_KEY' },
  custom: { label: 'Autre API compatible OpenAI', kind: 'openai', baseUrl: '' }
};

const DEFAULTS = { provider: 'ollama', models: {}, baseUrls: {}, keys: {}, contextTokens: 16384, temperature: .4, maxSteps: 0, allowPython: false, blenderPath: '',
  // Contexte et conversation.
  compactAt: 80, keepRecent: 8, keepImages: 2, toolResultChars: 300, maxOutputTokens: 8192,
  // Comportement.
  instructions: '', onlineAssets: true, watchBlender: true, pythonAuto: false, assetLibraries: [], style: 'realistic', replyStyle: 'brief', confirm: 'never', verify: true, autoSave: false, sceneContext: true };
export const REPLY_STYLES = ['brief', 'normal', 'detailed'];
export const STYLES_3D = ['realistic', 'free'];
export const CONFIRM_MODES = ['never', 'remove', 'always'];
export const configPath = () => process.env.WINTERLIGHT_AI_CONFIG || join(homedir(), '.winterlight', 'ai.json');

export async function readConfig() {
  try { return { ...DEFAULTS, ...JSON.parse(await readFile(configPath(), 'utf8')) }; }
  catch { return structuredClone(DEFAULTS); }
}

const clamp = (value, min, max, fallback) => (Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback);

export async function writeConfig(patch) {
  const config = await readConfig();
  if (patch.provider !== undefined) {
    if (!PROVIDERS[patch.provider]) throw Object.assign(new Error('Fournisseur inconnu.'), { status: 400 });
    config.provider = patch.provider;
  }
  const id = config.provider;
  if (patch.model !== undefined) config.models = { ...config.models, [id]: String(patch.model) };
  if (patch.baseUrl !== undefined) {
    const url = String(patch.baseUrl).trim().replace(/\/+$/, '');
    if (url && !/^https?:\/\//.test(url)) throw Object.assign(new Error('L’adresse doit commencer par http:// ou https://.'), { status: 400 });
    // Une clé n'est envoyée qu'à l'adresse pour laquelle elle a été saisie.
    if (url !== (config.baseUrls[id] ?? '')) delete config.keys[id];
    config.baseUrls = { ...config.baseUrls, [id]: url };
  }
  if (patch.apiKey !== undefined) {
    if (patch.apiKey) config.keys[id] = String(patch.apiKey).trim(); else delete config.keys[id];
  }
  if (patch.contextTokens !== undefined) config.contextTokens = Math.round(clamp(patch.contextTokens, 2048, 1_000_000, config.contextTokens));
  if (patch.temperature !== undefined) config.temperature = clamp(patch.temperature, 0, 1.5, config.temperature);
  if (patch.maxSteps !== undefined) config.maxSteps = Math.round(clamp(patch.maxSteps, 0, 1000, config.maxSteps));
  if (patch.allowPython !== undefined) config.allowPython = !!patch.allowPython;
  if (patch.blenderPath !== undefined) config.blenderPath = String(patch.blenderPath).trim();
  const integers = { compactAt: [30, 95], keepRecent: [2, 40], keepImages: [0, 8], toolResultChars: [100, 8000], maxOutputTokens: [256, 64000] };
  for (const [key, [min, max]] of Object.entries(integers)) if (patch[key] !== undefined) config[key] = Math.round(clamp(patch[key], min, max, config[key]));
  if (patch.instructions !== undefined) config.instructions = String(patch.instructions).slice(0, 4000);
  if (REPLY_STYLES.includes(patch.replyStyle)) config.replyStyle = patch.replyStyle;
  if (CONFIRM_MODES.includes(patch.confirm)) config.confirm = patch.confirm;
  if (STYLES_3D.includes(patch.style)) config.style = patch.style;
  if (patch.assetLibraries !== undefined) {
    config.assetLibraries = [patch.assetLibraries].flat().flatMap(item => String(item).split(/\s+/)).filter(url => /^https:\/\/\S+$/.test(url)).slice(0, 10);
  }
  for (const key of ['verify', 'autoSave', 'sceneContext', 'onlineAssets', 'watchBlender', 'pythonAuto']) if (patch[key] !== undefined) config[key] = !!patch[key];
  await mkdir(dirname(configPath()), { recursive: true, mode: 0o700 });
  await writeFile(configPath(), `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  await chmod(configPath(), 0o600);
  return config;
}

// Fournisseur actif, prêt à l'emploi.
export function activeProvider(config) {
  const spec = PROVIDERS[config.provider] ?? PROVIDERS.ollama;
  const custom = config.baseUrls?.[config.provider];
  // La clé d'environnement ne vaut que pour l'adresse officielle.
  const apiKey = config.keys?.[config.provider] || (!custom && spec.env ? process.env[spec.env] : '') || '';
  return { id: config.provider, ...spec, baseUrl: custom || spec.baseUrl, apiKey, model: config.models?.[config.provider] || '' };
}

// Vue envoyée au navigateur : jamais de clé, seulement sa présence.
export function publicConfig(config) {
  const { keys, ...rest } = config;
  const active = activeProvider(config);
  return { ...rest, model: active.model, baseUrl: active.baseUrl, hasKey: !!active.apiKey,
    providers: Object.entries(PROVIDERS).map(([id, spec]) => ({ id, label: spec.label, local: !!spec.local })) };
}
