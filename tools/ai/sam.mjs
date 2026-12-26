// SAM 3, détecteur facultatif installé hors du dépôt : WINTERLIGHT_SAM3 désigne le dossier qui contient
// .venv (sam3-mlx, mlx-vlm) et weights (mlx-community/sam3-8bit, licence SAM).
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { SAM_PROMPTS } from '../../src/ai/sam-shapes.js';

const home = () => process.env.WINTERLIGHT_SAM3 || join(homedir(), 'dev', 'winterlight-labs', 'sam3');
const python = () => join(home(), '.venv', 'bin', 'python');
export const samAvailable = () => existsSync(python()) && existsSync(join(home(), 'weights', 'model.safetensors'));

export async function samDetect(reference, signal) {
  if (!samAvailable()) throw new Error('SAM 3 n’est pas installé (voir docs/reconstruction.md).');
  const work = await mkdtemp(join(tmpdir(), 'winterlight-sam3-'));
  try {
    const photo = join(work, reference.mime === 'image/png' ? 'photo.png' : 'photo.jpg');
    await writeFile(photo, Buffer.from(reference.data, 'base64'));
    const script = join(import.meta.dirname, '..', 'external', 'sam3.py');
    const out = await new Promise((resolve, reject) => execFile(python(), ['-I', script, photo, join(home(), 'weights'), ...SAM_PROMPTS],
      { cwd: work, signal, timeout: 600_000, maxBuffer: 32 * 1024 * 1024 },
      (error, stdout, stderr) => error ? reject(new Error(`SAM 3 : ${stderr.trim().split('\n').at(-1) || error.message}`)) : resolve(stdout)));
    const line = out.split('\n').find(text => text.startsWith('SAM3 '));
    if (!line) throw new Error('SAM 3 n’a rien renvoyé.');
    return JSON.parse(line.slice(5));
  } finally { await rm(work, { recursive: true, force: true }); }
}
