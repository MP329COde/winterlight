// File de précalcul planifiée : « précalcule quand je ne suis pas là, de telle heure à telle heure ».
//   GET  /__editor/queue               file + réglages + état de la fenêtre
//   POST /__editor/queue               { variant } ajoute un élément
//   POST /__editor/queue/:id/cancel    annule (arrête le précalcul s'il tourne)
//   POST /__editor/queue/run-now       lance tout de suite, sans attendre la fenêtre
//   PUT  /__editor/queue/settings      met à jour les réglages (fusion partielle)
//   GET  /__editor/queue/events        flux Server-Sent Events (état complet à chaque changement)
// Le précalcul est incrémental : arrêter un élément puis le relancer reprend là où il en était.
import { spawn, execFile } from 'node:child_process';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const LOG_LINES = 50;
const TICK_MS = 30_000;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const DEFAULT_SETTINGS = Object.freeze({
  window: { enabled: false, start: '22:00', end: '07:00' },
  maxParallel: 1,
  priority: 'low',
  pauseOnBattery: true,
  stopOutsideWindow: true,
  idleOnly: false
});

function minutes(hhmm) {
  const match = TIME.exec(hhmm ?? '');
  if (!match) throw Object.assign(new Error(`Heure invalide « ${hhmm} » (attendu HH:MM).`), { status: 400 });
  return Number(match[1]) * 60 + Number(match[2]);
}

// Vrai si `date` (heure locale) tombe dans [start, end[. Une fenêtre peut passer minuit (22:00 → 07:00) ;
// start === end signifie « toute la journée ».
export function inWindow(date, start, end) {
  const now = date.getHours() * 60 + date.getMinutes();
  const from = minutes(start), to = minutes(end);
  if (from === to) return true;
  return from < to ? now >= from && now < to : now >= from || now < to;
}

// macOS uniquement : `pmset -g batt` indique la source d'alimentation. Ailleurs : jamais « sur batterie ».
export function defaultOnBattery() {
  if (process.platform !== 'darwin') return Promise.resolve(false);
  return new Promise(resolve => execFile('pmset', ['-g', 'batt'], { timeout: 5000 },
    (error, stdout) => resolve(!error && /Battery Power/.test(stdout))));
}

// Inactivité (macOS) : secondes depuis la dernière saisie, via ioreg. Ailleurs : considéré inactif.
export function defaultIdleSeconds() {
  if (process.platform !== 'darwin') return Promise.resolve(Infinity);
  return new Promise(resolve => execFile('ioreg', ['-c', 'IOHIDSystem', '-d', '4'], { timeout: 5000 }, (error, stdout) => {
    const match = !error && /"HIDIdleTime"\s*=\s*(\d+)/.exec(stdout);
    resolve(match ? Number(match[1]) / 1e9 : Infinity);
  }));
}

export function defaultSpawnBake(variant, { priority = 'low', root = projectRoot } = {}) {
  const child = spawn(process.execPath, [join(root, 'tools/bake.mjs'), '--variants', variant, '--gpu'],
    { cwd: root, env: { ...process.env, FORCE_COLOR: '0' } });
  if (priority === 'low') { try { os.setPriority(child.pid, 15); } catch { /* plateforme sans priorités */ } }
  return child;
}

// Arrêt d'un précalcul : SIGTERM laisse bake.mjs fermer Chromium et ffmpeg et supprimer ses images
// intermédiaires ; s'il ne s'est pas arrêté après le délai de grâce, il est tué.
export function terminate(child, graceMs = 15_000) {
  if (!child || child.exitCode != null || child.signalCode != null) return;
  child.kill('SIGTERM');
  const timer = setTimeout(() => { if (child.exitCode == null && child.signalCode == null) child.kill('SIGKILL'); }, graceMs);
  timer.unref?.();
  child.once?.('close', () => clearTimeout(timer));
}

function validateSettings(current, patch = {}) {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) throw Object.assign(new Error('Réglages invalides.'), { status: 400 });
  const next = { ...current, ...patch, window: { ...current.window, ...(patch.window ?? {}) } };
  minutes(next.window.start); minutes(next.window.end);
  next.window.enabled = Boolean(next.window.enabled);
  if (!Number.isInteger(next.maxParallel) || next.maxParallel < 1 || next.maxParallel > 8) throw Object.assign(new Error('maxParallel doit être un entier entre 1 et 8.'), { status: 400 });
  if (next.priority !== 'low' && next.priority !== 'normal') throw Object.assign(new Error('priority : « low » ou « normal ».'), { status: 400 });
  for (const key of ['pauseOnBattery', 'stopOutsideWindow', 'idleOnly']) next[key] = Boolean(next[key]);
  return next;
}

export function createBakeQueue({
  root = projectRoot,
  stateFile = join(root, '.winterlight/bake-queue.json'),
  spawnBake = (variant, options) => defaultSpawnBake(variant, { ...options, root }),
  onBattery = defaultOnBattery,
  idleSeconds = defaultIdleSeconds,
  idleThreshold = 600,
  now = () => new Date(),
  tickMs = TICK_MS
} = {}) {
  let items = [];
  let settings = structuredClone(DEFAULT_SETTINGS);
  let runNow = false;
  let blocked = null; // raison pour laquelle rien ne démarre (fenêtre, batterie, activité)
  const running = new Map(); // id → processus
  const listeners = new Set();
  let timer = null;

  if (existsSync(stateFile)) {
    try {
      const saved = JSON.parse(readFileSync(stateFile, 'utf8'));
      settings = validateSettings(settings, saved.settings ?? {});
      // Un élément « running » au moment de l'arrêt du serveur est remis en file : le précalcul reprendra.
      items = (saved.items ?? []).map(item => item.status === 'running' ? { ...item, status: 'queued', startedAt: null } : item);
    } catch { /* état illisible : on repart d'une file vide */ }
  }

  function persist() {
    mkdirSync(dirname(stateFile), { recursive: true });
    const tmp = `${stateFile}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify({ settings, items }, null, 2));
    renameSync(tmp, stateFile);
  }

  function windowState() {
    const { enabled, start, end } = settings.window;
    return { enabled, open: !enabled || inWindow(now(), start, end), runNow, blocked };
  }

  function snapshot() { return { items: structuredClone(items), settings: structuredClone(settings), window: windowState() }; }

  function changed() {
    persist();
    const state = snapshot();
    for (const listener of listeners) { try { listener(state); } catch { /* auditeur défaillant ignoré */ } }
  }

  function appendLog(item, text) {
    for (const line of text.split(/[\r\n]+/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      item.log.push(trimmed);
      const match = /:\s*(\d{1,3})\s*%/.exec(trimmed);
      if (match) item.progress = Math.min(1, Number(match[1]) / 100);
    }
    if (item.log.length > LOG_LINES) item.log.splice(0, item.log.length - LOG_LINES);
  }

  function start(item) {
    item.status = 'running'; item.startedAt = now().toISOString(); item.endedAt = null; item.stopping = undefined;
    let child;
    try { child = spawnBake(item.variant, { priority: settings.priority }); }
    catch (error) { item.status = 'failed'; item.endedAt = now().toISOString(); appendLog(item, `Échec du lancement : ${error.message}`); return; }
    running.set(item.id, child);
    const onData = chunk => { appendLog(item, chunk.toString()); changed(); };
    child.stdout?.on('data', onData); child.stderr?.on('data', onData);
    child.on('error', error => appendLog(item, `Échec du lancement : ${error.message}`));
    let closed = false;
    child.on('close', (code, signal) => {
      if (closed) return;
      closed = true;
      running.delete(item.id);
      if (item.status === 'running') {
        if (item.stopping === 'window') { item.status = 'queued'; appendLog(item, 'Hors fenêtre : arrêté, reprendra plus tard.'); }
        else {
          item.status = code === 0 ? 'done' : 'failed'; if (code === 0) item.progress = 1; item.endedAt = now().toISOString();
          if (code !== 0) appendLog(item, signal ? `Précalcul interrompu (${signal}).` : `Précalcul en échec (code ${code ?? '?'}) : voir les lignes ci-dessus.`);
        }
      }
      delete item.stopping;
      changed();
      tick();
    });
  }

  let ticking = null;
  // Un passage du planificateur : arrête hors fenêtre, puis démarre ce qui peut l'être.
  // Une demande arrivée pendant un passage en relance un autre juste après (rien n'est perdu).
  async function tick() {
    if (ticking) return ticking.then(() => tick());
    ticking = (async () => {
      const queued = items.filter(item => item.status === 'queued');
      if (runNow && !queued.length && !running.size) runNow = false;
      const { open } = windowState();
      const allowed = runNow || open;
      if (!allowed && settings.stopOutsideWindow) {
        for (const [id, child] of running) { const item = items.find(entry => entry.id === id); if (item) item.stopping = 'window'; terminate(child); }
      }
      let reason = allowed ? null : 'window';
      if (allowed && queued.length && running.size < settings.maxParallel) {
        if (settings.pauseOnBattery && await onBattery()) reason = 'battery';
        else if (!runNow && settings.idleOnly && (await idleSeconds()) < idleThreshold) reason = 'active';
        else for (const item of queued.slice(0, settings.maxParallel - running.size)) start(item);
      }
      blocked = reason;
      changed();
    })().finally(() => { ticking = null; });
    return ticking;
  }

  const queue = {
    get settings() { return structuredClone(settings); },
    snapshot,
    tick,
    add(variant) {
      if (typeof variant !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(variant)) throw Object.assign(new Error('Variante invalide.'), { status: 400 });
      const existing = items.find(item => item.variant === variant && (item.status === 'queued' || item.status === 'running'));
      if (existing) return existing;
      const item = { id: randomUUID(), variant, addedAt: now().toISOString(), status: 'queued', progress: 0, log: [], startedAt: null, endedAt: null };
      items.push(item);
      changed();
      tick();
      return item;
    },
    cancel(id) {
      const item = items.find(entry => entry.id === id);
      if (!item) return null;
      if (item.status === 'queued' || item.status === 'running') {
        item.status = 'cancelled'; item.endedAt = now().toISOString();
        terminate(running.get(id));
        appendLog(item, 'Annulé : arrêt du précalcul.');
        changed();
      }
      return item;
    },
    runNow() { runNow = true; return tick(); },
    updateSettings(patch) { settings = validateSettings(settings, patch); changed(); tick(); return structuredClone(settings); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    start() { if (!timer) { timer = setInterval(tick, tickMs); timer.unref?.(); tick(); } return queue; },
    // Arrêt du serveur : les précalculs en cours sont interrompus et reprendront au prochain démarrage.
    stop() {
      clearInterval(timer); timer = null;
      for (const [id, child] of running) { const item = items.find(entry => entry.id === id); if (item) item.stopping = 'window'; terminate(child); }
    }
  };
  return queue;
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function trusted(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  if (req.headers['x-winterlight-editor'] !== '1') return false;
  const origin = req.headers.origin;
  return !origin || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin);
}

function readJson(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) { reject(Object.assign(new Error('Requête trop volumineuse.'), { status: 413 })); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      try { resolve(text ? JSON.parse(text) : {}); } catch (error) { reject(Object.assign(error, { status: 400 })); }
    });
    req.on('error', reject);
  });
}

export function createBakeQueueMiddleware(queue) {
  return async function bakeQueueMiddleware(req, res, next) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/__editor/queue' && !url.pathname.startsWith('/__editor/queue/')) { next(); return; }
    if (!trusted(req)) { send(res, 403, { error: 'Requête refusée.' }); return; }
    const parts = url.pathname.split('/').slice(3).filter(Boolean); // après /__editor/queue
    try {
      if (!parts.length && req.method === 'GET') { send(res, 200, queue.snapshot()); return; }
      if (!parts.length && req.method === 'POST') { send(res, 201, queue.add((await readJson(req)).variant)); return; }
      if (parts[0] === 'events' && parts.length === 1 && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        const write = state => res.write(`data: ${JSON.stringify(state)}\n\n`);
        write(queue.snapshot());
        const unsubscribe = queue.subscribe(write);
        const ping = setInterval(() => res.write(': ping\n\n'), 25_000); ping.unref?.();
        req.on('close', () => { unsubscribe(); clearInterval(ping); });
        return;
      }
      if (parts[0] === 'run-now' && parts.length === 1 && req.method === 'POST') { await queue.runNow(); send(res, 200, queue.snapshot()); return; }
      if (parts[0] === 'settings' && parts.length === 1 && req.method === 'PUT') { send(res, 200, queue.updateSettings(await readJson(req))); return; }
      if (parts.length === 2 && parts[1] === 'cancel' && req.method === 'POST') {
        const item = queue.cancel(decodeURIComponent(parts[0]));
        if (item) send(res, 200, item); else send(res, 404, { error: 'Élément introuvable.' });
        return;
      }
      send(res, 404, { error: 'Ressource inconnue.' });
    } catch (error) {
      send(res, error.status || 500, { error: error.message });
    }
  };
}
