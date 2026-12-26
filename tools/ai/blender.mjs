// Modélisation avec Blender : sur le Blender ouvert (extension Winterlight Bridge) s'il répond,
// sinon dans un Blender sans interface.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FINISHES, encodePng, finishPixels } from '../../src/finishes.js';

export const BRIDGE_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'blender', 'winterlight_bridge.py');
const stateFile = () => process.env.WINTERLIGHT_BLENDER_STATE || join(homedir(), '.winterlight', 'blender-bridge.json');

export function findBlender(configured) {
  const candidates = [configured, process.env.BLENDER, join(homedir(), '.local', 'bin', 'blender'),
    '/Applications/Blender.app/Contents/MacOS/Blender', '/usr/bin/blender', '/usr/local/bin/blender', '/opt/homebrew/bin/blender'];
  return candidates.find(path => path && existsSync(path)) ?? null;
}

// node:http et non fetch : avec Node 24 sur macOS, fetch vers le pont peut lever une exception non
// rattrapable (setTypeOfService EINVAL) qui arrête le serveur de l'éditeur.
async function callBridge(body, timeout) {
  const { port, token } = JSON.parse(await readFile(stateFile(), 'utf8'));
  const data = Buffer.from(JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method: 'POST', path: '/', agent: false, signal: AbortSignal.timeout(timeout),
      headers: { 'Content-Type': 'application/json', 'Content-Length': data.length, 'X-Winterlight-Token': token } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (error) { reject(error); } });
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(data);
  });
}

export async function blenderStatus(configured) {
  const live = await callBridge({ ping: true }, 1500).catch(() => null);
  return { path: findBlender(configured), live: live?.ok ? live.blender : null, outdated: !!live?.ok && !(live.features >= 2), features: live?.ok ? live.features ?? 1 : 0, addon: BRIDGE_SCRIPT };
}

// Blender visible, pont actif : déjà ouvert, sinon lancé et attendu. Sans Blender, ou s'il ne
// répond pas, le travail se fait sans interface : rien n'est bloquant.
let launched = 0;
export async function ensureBlender({ blenderPath, signal, timeout = 25_000 } = {}) {
  let status = await blenderStatus(blenderPath);
  if (status.live || !status.path) return status;
  // Un lancement récent qui n'a pas répondu n'est pas répété à chaque objet.
  if (Date.now() - launched < 120_000) return status;
  launched = Date.now();
  const child = spawn(status.path, ['--python', BRIDGE_SCRIPT, '--', '--serve'], { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
  for (const end = Date.now() + timeout; Date.now() < end && !signal?.aborted && !status.live;) {
    await new Promise(resolve => setTimeout(resolve, 500));
    status = await blenderStatus(blenderPath);
  }
  return status;
}

function headless(blender, jobPath, signal) {
  return new Promise((resolve, reject) => {
    execFile(blender, ['-b', '--factory-startup', '--python-exit-code', '1', '--python', BRIDGE_SCRIPT, '--', jobPath],
      { timeout: 180_000, maxBuffer: 1 << 24, signal }, (error, stdout, stderr) => {
        const line = stdout.split('\n').find(item => item.startsWith('WINTERLIGHT_RESULT '));
        if (line) resolve(JSON.parse(line.slice('WINTERLIGHT_RESULT '.length)));
        else reject(new Error(`Blender a échoué : ${(stderr || stdout || error?.message || '').slice(-800)}`));
      });
  });
}

// job : { name, parts } ou { name, code }. Renvoie { bytes, live, objects }.
export async function buildModel(job, { blenderPath, signal } = {}) {
  const folder = await mkdtemp(join(tmpdir(), 'winterlight-blender-'));
  try {
    const output = join(folder, 'modele.glb');
    // Matières : images écrites ici, les pièces ne donnent que leur nom (jamais un chemin).
    const wanted = job.code || job.house ? Object.keys(FINISHES) : [...new Set((job.parts ?? []).map(part => part.finish).filter(name => Object.hasOwn(FINISHES, name)))];
    const finishes = {};
    for (const name of wanted) {
      const pixels = finishPixels(name), entry = finishes[name] = { size: FINISHES[name].size };
      for (const kind of ['color', 'normal']) await writeFile(entry[kind] = join(folder, `${name}-${kind}.png`), encodePng(pixels[kind]));
    }
    // Maison d'après photo : la photo et le rendu transitent par le dossier temporaire.
    let house = job.house;
    if (house?.photo?.data) {
      const photo = join(folder, `photo.${/png/.test(house.photo.mime) ? 'png' : 'jpg'}`);
      await writeFile(photo, Buffer.from(house.photo.data, 'base64'));
      house = { ...house, photo, render: join(folder, 'rendu.png') };
    }
    const full = { ...job, ...(house ? { house } : {}), output, finishes };
    const status = await blenderStatus(blenderPath);
    let result;
    const inBackground = async () => {
      if (!status.path) throw new Error('Blender introuvable : installez-le ou indiquez son chemin dans les réglages de l’assistant.');
      const jobPath = join(folder, 'job.json');
      await writeFile(jobPath, JSON.stringify(full));
      return headless(status.path, jobPath, signal);
    };
    // Une ancienne extension ne filtre pas les scripts : sans confirmation, elle n'en reçoit pas.
    let live = !!status.live && !(job.strict && status.features < 3) && !(job.house && status.features < 5);
    result = live ? await callBridge(full, 200_000) : await inBackground();
    // Le Blender ouvert échoue (extension ancienne, scène en cours d'édition) : même travail en arrière-plan.
    if (live && !result.ok && status.path) { live = false; result = await inBackground(); }
    if (!result.ok) throw new Error(`Blender : ${result.error}`);
    const render = house?.render ? await readFile(house.render).catch(() => null) : null;
    return { bytes: await readFile(output), live, objects: result.objects, render };
  } finally { await rm(folder, { recursive: true, force: true }); }
}

const missing = () => Object.assign(new Error('Blender introuvable : installez-le ou indiquez son chemin dans les réglages de l’assistant.'), { status: 409 });
const outdated = () => Object.assign(new Error('L’extension Winterlight du Blender ouvert est ancienne : réinstallez-la puis relancez Blender.'), { status: 409 });

// Ouvre un .glb dans le Blender déjà ouvert, sinon lance Blender avec le pont actif.
export async function openInBlender(file, { blenderPath } = {}) {
  const status = await blenderStatus(blenderPath);
  if (status.live) {
    if (status.outdated) throw outdated();
    const result = await callBridge({ open: file }, 60_000);
    if (!result.ok) throw new Error(`Blender : ${result.error}`);
    return { launched: false };
  }
  if (!status.path) throw missing();
  const child = spawn(status.path, ['--python', BRIDGE_SCRIPT, '--', '--serve', file], { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
  return { launched: true };
}

// Exporte la sélection du Blender ouvert.
export async function pullSelection({ blenderPath } = {}) {
  const status = await blenderStatus(blenderPath);
  if (!status.live) throw Object.assign(new Error('Aucun Blender ouvert avec l’extension Winterlight.'), { status: 409 });
  if (status.outdated) throw outdated();
  const folder = await mkdtemp(join(tmpdir(), 'winterlight-blender-'));
  try {
    const output = join(folder, 'selection.glb');
    const result = await callBridge({ pull: true, output }, 120_000);
    if (!result.ok) throw Object.assign(new Error(`Blender : ${result.error}`), { status: 409 });
    return { bytes: await readFile(output), objects: result.objects };
  } finally { await rm(folder, { recursive: true, force: true }); }
}

// Installe et active l'extension (préférences de l'utilisateur) : sur sa demande uniquement.
export async function installAddon({ blenderPath } = {}) {
  const path = findBlender(blenderPath);
  if (!path) throw missing();
  await new Promise((resolve, reject) => {
    execFile(path, ['-b', '--python-exit-code', '1', '--python', BRIDGE_SCRIPT, '--', '--install'], { timeout: 180_000, maxBuffer: 1 << 24 },
      (error, stdout, stderr) => (stdout.includes('WINTERLIGHT_RESULT ') ? resolve()
        : reject(new Error(`Installation impossible : ${(stderr || stdout || error?.message || '').slice(-600)}`))));
  });
  return { installed: true };
}
