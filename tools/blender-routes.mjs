// Aller-retour avec Blender.
//   POST /__editor/blender-edit/:nom       (GLB de l'objet) : ouvre Blender dessus
//   GET  /__editor/blender-edit/:nom       { saved } : date du dernier enregistrement fait dans Blender (0 : aucun)
//   GET  /__editor/blender-edit/:nom/file  le GLB réexporté
import { spawn } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const NAME = /^[a-z0-9][a-z0-9-]{0,60}$/;
const MAX = 80 * 1024 * 1024;

// Le .blend est enregistré d'emblée : Ctrl+S ne demande rien et réexporte le GLB.
export const SCRIPT = `
import bpy, sys
from bpy.app.handlers import persistent
source, result, work = sys.argv[sys.argv.index('--') + 1:]
for item in list(bpy.data.objects):
    bpy.data.objects.remove(item, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=source)
bpy.ops.wm.save_as_mainfile(filepath=work)

@persistent
def send_back(*_):
    bpy.ops.export_scene.gltf(filepath=result, export_format='GLB')

bpy.app.handlers.save_post.append(send_back)
`;

export function blenderCommand() {
  return [process.env.BLENDER, '/Applications/Blender.app/Contents/MacOS/Blender', 'C:\\\\Program Files\\\\Blender Foundation\\\\Blender\\\\blender.exe', '/usr/bin/blender']
    .find(path => path && existsSync(path)) ?? 'blender';
}

export async function handleBlender(req, res, url, { dir, readBody, send, launch = spawn }) {
  const [, , resource, name, part] = url.pathname.split('/');
  if (resource !== 'blender-edit') return false; // « blender » appartient à l'atelier 3D (studio-routes)
  if (!NAME.test(name ?? '')) { send(res, 400, { error: 'Nom d’objet invalide.' }); return true; }
  const folder = join(dirname(dir), '.winterlight', 'blender');
  const source = join(folder, `${name}-envoye.glb`), result = join(folder, `${name}.glb`);
  if (req.method === 'POST') {
    const bytes = await readBody(req, MAX);
    if (bytes.subarray(0, 4).toString('latin1') !== 'glTF') { send(res, 400, { error: 'Objet illisible.' }); return true; }
    await mkdir(folder, { recursive: true });
    await writeFile(source, bytes);
    await rm(result, { force: true });
    const script = join(folder, 'aller-retour.py');
    await writeFile(script, SCRIPT);
    const child = launch(blenderCommand(), ['--python', script, '--', source, result, join(folder, `${name}.blend`)], { detached: true, stdio: 'ignore' });
    const failed = await new Promise(done => { child.once?.('error', () => done(true)); child.once?.('spawn', () => done(false)); if (!child.once) done(false); });
    if (failed) { send(res, 409, { error: 'Blender est introuvable. Installez-le, ou indiquez son chemin dans la variable BLENDER.' }); return true; }
    child.unref?.();
    send(res, 201, { name });
    return true;
  }
  if (req.method === 'GET' && part === 'file') {
    if (!existsSync(result)) { send(res, 404, { error: 'Rien d’enregistré dans Blender.' }); return true; }
    res.setHeader('Content-Type', 'model/gltf-binary');
    res.setHeader('Cache-Control', 'no-store');
    createReadStream(result).pipe(res);
    return true;
  }
  if (req.method === 'GET') { send(res, 200, { saved: (await stat(result).catch(() => null))?.mtimeMs ?? 0 }); return true; }
  return false;
}
