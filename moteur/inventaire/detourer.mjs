// Choisit le meilleur détoureur installé et transmet ses réponses mot par mot, dès qu'elles arrivent.
// SAM 3 sur Mac Apple Silicon ; sinon Grounding DINO + SAM 2.1, sur processeur, partout.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const LABO = join(homedir(), 'dev', 'winterlight-labs'), outil = nom => fileURLToPath(new URL(`../outils/${nom}`, import.meta.url));

export function detoureurs() {
  const sam3 = process.env.MOTEUR_SAM3 || join(LABO, 'sam3'), portable = process.env.MOTEUR_DETOUREUR || join(LABO, 'sandbox-3d');
  const python = join(sam3, '.venv', 'bin', 'python'), liste = [];
  if (process.platform === 'darwin' && process.arch === 'arm64' && existsSync(python) && existsSync(join(sam3, 'weights', 'model.safetensors')))
    liste.push({ id: 'sam3', nom: 'SAM 3', materiel: 'GPU Apple', commande: python, args: (photo, mots) => ['-I', outil('detourer_sam3.py'), photo, mots, join(sam3, 'weights')] });
  if (existsSync(join(portable, 'js', 'node_modules', '@huggingface', 'transformers')) && existsSync(join(portable, 'models', 'hf')))
    liste.push({ id: 'portable', nom: 'Grounding DINO + SAM 2.1', materiel: 'CPU', commande: process.execPath, args: (photo, mots) => [outil('detourer_portable.mjs'), photo, mots, portable] });
  const voulu = process.env.MOTEUR_DETOUREUR_ID;
  return voulu ? liste.filter(d => d.id === voulu) : liste;
}

// surLigne(ligne, tete) est attendue : elle peut écrire une image ou lever une erreur pour arrêter.
export async function detourer(detoureur, photo, { mots, zoom = [] }, { signal, surLigne }) {
  const dossier = await mkdtemp(join(tmpdir(), 'moteur-detourage-'));
  try {
    const demande = join(dossier, 'mots.json'); await writeFile(demande, JSON.stringify({ mots, zoom }));
    const enfant = spawn(detoureur.commande, detoureur.args(photo, demande), { signal, stdio: ['ignore', 'pipe', 'pipe'] });
    let bruit = '', tete = null; enfant.stderr.on('data', d => { bruit = (bruit + d).slice(-4000); });
    const fin = new Promise((oui, non) => { enfant.on('error', non); enfant.on('close', code => code ? non(new Error(`${detoureur.nom} s’est arrêté : ${bruit.trim().split('\n').at(-1)?.slice(0, 200) || `code ${code}`}`)) : oui()); });
    fin.catch(() => {}); // l'erreur est relue plus bas, après les lignes déjà reçues
    try {
      for await (const texte of createInterface({ input: enfant.stdout })) {
        if (!texte.startsWith('{')) continue;
        const ligne = JSON.parse(texte);
        if (ligne.taille) tete = ligne; else await surLigne(ligne, tete);
      }
    } catch (erreur) { enfant.kill(); throw erreur; }
    await fin;
    return tete;
  } finally { await rm(dossier, { recursive: true, force: true }); }
}
