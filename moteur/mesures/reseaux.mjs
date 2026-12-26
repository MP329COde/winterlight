// Réseaux de mesure facultatifs, installés hors du module : GeoCalib (caméra) et Depth Anything 3 (profondeur,
// caméra). Ce sont des instruments, pas des assistants. Absents ou en panne, le calcul continue sans eux.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LABO = join(homedir(), 'dev', 'winterlight-labs');
const PYTHON = process.env.MOTEUR_GEOCALIB_PYTHON || join(LABO, 'recherche', 'geocalib-env', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const PROFONDEUR = process.env.MOTEUR_PROFONDEUR || join(LABO, 'depth', 'depth.mjs');
const DEG = 180 / Math.PI;

const executer = (commande, args, signal) => new Promise((oui, non) => execFile(commande, args, { signal, timeout: 180000, maxBuffer: 1 << 26 }, (erreur, sortie) => erreur ? non(erreur) : oui(sortie)));

// Repère de GeoCalib : même sens d'inclinaison que le nôtre, roulis opposé.
export const depuisGeocalib = ({ champ, pitch, roll }) => ({ source: 'GeoCalib', champ, inclinaison: pitch, roulis: -roll });
export const depuisProfondeur = ({ fy }) => ({ source: 'Depth Anything 3', champ: 2 * Math.atan(.5 / fy) * DEG });

// format : largeur / hauteur. Le réseau de profondeur étire l'image en 16/9 : loin de ce format, son champ est faux.
export async function mesurerReseaux(photo, { signal, format = 16 / 9 } = {}) {
  const indices = [], absents = []; let profondeur = null;
  const essayer = async (nom, present, faire) => {
    if (!present) return absents.push(`${nom} : non installé`);
    try { await faire(); } catch (erreur) { if (signal?.aborted) throw erreur; absents.push(`${nom} : ${String(erreur.message).split('\n')[0].slice(0, 160)}`); }
  };
  await Promise.all([
    essayer('GeoCalib', existsSync(PYTHON), async () => {
      const sortie = await executer(PYTHON, [fileURLToPath(new URL('../outils/lire_geocalib.py', import.meta.url)), photo], signal);
      indices.push(depuisGeocalib(JSON.parse(sortie.trim().split('\n').at(-1))));
    }),
    essayer('Depth Anything 3', existsSync(PROFONDEUR), async () => {
      const dossier = await mkdtemp(join(tmpdir(), 'moteur-profondeur-'));
      try {
        await executer(process.execPath, [PROFONDEUR, photo, join(dossier, 'p.json')], signal);
        profondeur = JSON.parse(await readFile(join(dossier, 'p.json'), 'utf8'));
        if (format > 1.55 && format < 2.05) indices.push(depuisProfondeur(profondeur));
        else absents.push('Depth Anything 3 : champ non retenu, format de photo trop différent du 16/9');
      } finally { await rm(dossier, { recursive: true, force: true }); }
    })
  ]);
  indices.sort((a, b) => a.source.localeCompare(b.source));
  if (indices.some(i => !Object.values(i).every(v => typeof v === 'string' || Number.isFinite(v)))) throw new Error('Mesure de caméra illisible.');
  return { indices, profondeur, absents };
}
