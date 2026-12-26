// Faux moteur de reconstruction pour les tests de « Importer une photo » : aucune IA, aucun calcul.
// node faux-moteur.mjs <photo> <dossier> <ia> [reussi|lent|echec|plantage|sans-scene] [pause en ms]
import { appendFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeCubeGlb } from './glb.js';

const [photo, dossier, ia, mode = 'reussi', pause = '20'] = process.argv.slice(2);
const attendre = ms => new Promise(resolve => setTimeout(resolve, ms));
const ecrire = (nom, contenu) => { writeFileSync(join(dossier, `${nom}.tmp`), contenu); renameSync(join(dossier, `${nom}.tmp`), join(dossier, nom)); };
const etat = (etape, pourcent, extra = {}) => ecrire('etat.json', JSON.stringify({ etape, pourcent, restant_s: 90, fini: false, erreur: null, ...extra }));
const action = texte => appendFileSync(join(dossier, 'actions.jsonl'), `${JSON.stringify({ t: 0, etape: 'caméra', action: texte })}\n`);
process.on('SIGTERM', () => { etat(null, 40, { fini: true, erreur: 'Calcul annulé.' }); process.exit(130); });

if (mode === 'plantage') { console.error('Photo introuvable : test'); process.exit(1); }
etat('Lecture de la photo', 5);
action(`Lecture de la photo (assistant : ${ia})`);
await attendre(Number(pause));
etat('Inventaire : détourage de chaque élément', 40);
action('Inventaire en cours');
await attendre(mode === 'lent' ? 60_000 : Number(pause));
if (mode === 'echec') { etat(null, 40, { fini: true, erreur: 'Photo illisible : l’image est presque unie.' }); process.exit(1); }
if (mode !== 'sans-scene') {
  ecrire('photo3d-test-vase.glb', makeCubeGlb());
  ecrire('scene.json', JSON.stringify({ format: 1, id: 'photo3d-test', base: 'empty', label: { fr: 'Photo de test' }, elements: [
    { id: 'mur-1', type: 'wall', params: {} },
    { id: 'vase', type: 'model', model: 'content/models/photo3d-test-vase.glb', position: [0, 0, 0], params: {} }
  ] }));
}
ecrire('signalement.json', JSON.stringify({ problemes: [] }));
ecrire('verification.json', JSON.stringify({ version: 1, elements: [{ id: 'vase', nom: 'Vase', ids: ['vase'], raisons: ['reconnaissance peu sûre'], conseil: 'verifier' }] }));
etat('Images de contrôle', 100, { fini: true, restant_s: 0 });
