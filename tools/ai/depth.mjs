// Profondeur facultative (Depth Anything 3 Small, Apache-2.0), installée hors du dépôt : elle donne à
// chaque meuble sa distance réelle. Absente ou en échec, le placement par le sol reste en place.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const HOME = process.env.WINTERLIGHT_DEPTH || join(homedir(), 'dev', 'winterlight-labs', 'depth');
export const depthAvailable = () => existsSync(join(HOME, 'depth.mjs'));

// Distances en mètres, pied de chaque boîte (0..1000). L'échelle vient du sol : caméra à `eye` mètres.
export function distancesFrom({ width, height, fy, cy, depth }, items, eye = 1.8) {
  const at = (u, v) => depth[Math.min(height - 1, Math.max(0, Math.round(v / 1000 * height))) * width + Math.min(width - 1, Math.max(0, Math.round(u / 1000 * width)))];
  const downs = [];
  for (let v = 840; v <= 980; v += 20) for (let u = 150; u <= 850; u += 50) downs.push((v / 1000 - cy) / fy * at(u, v));
  // Le sol est ce qu'il y a de plus bas : les meubles du premier plan le masquent en partie.
  const floor = downs.sort((a, b) => a - b)[Math.floor(downs.length * .8)];
  if (!(floor > 0)) return items;
  const scale = eye / floor;
  return items.map(([x0, y0, x1, y1]) => {
    const near = [.35, .5, .65].map(t => at(x0 + (x1 - x0) * t, y1 - (y1 - y0) * .2)).sort((a, b) => a - b)[1];
    return Math.round(near * scale * 100) / 100;
  });
}

export async function withDistances(plan, reference, signal) {
  const items = plan.room?.items;
  if (!items?.length || !depthAvailable()) return plan;
  const dir = await mkdtemp(join(tmpdir(), 'wl-depth-'));
  try {
    const input = join(dir, 'photo'), output = join(dir, 'depth.json');
    await writeFile(input, Buffer.from(reference.data, 'base64'));
    await new Promise((resolve, reject) => execFile(process.execPath, [join(HOME, 'depth.mjs'), input, output], { timeout: 60000, signal }, error => error ? reject(error) : resolve()));
    const found = distancesFrom(JSON.parse(await readFile(output, 'utf8')), items.map(item => item.box));
    return { ...plan, room: { ...plan.room, items: items.map((item, i) => typeof found[i] === 'number' ? { ...item, distance: found[i] } : item) } };
  } catch (error) {
    if (signal?.aborted) throw error;
    return plan;
  } finally { await rm(dir, { recursive: true, force: true }); }
}
