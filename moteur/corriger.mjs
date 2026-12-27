#!/usr/bin/env node
// Corriger un défaut signalé : « analyser » regarde la zone entourée (photo à côté de la reconstruction) et propose ;
// « appliquer » retire, recherche de nouveau ou change la matière dans cette zone seulement.
// Usage : node moteur/corriger.mjs analyser|appliquer <dossier du calcul> <demande.json> [--ia oui|non]
import { readFile, readdir, writeFile, rename } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ecrireJpeg, encoderJpeg, lireImage } from './io/image.mjs';
import { assistant, fournisseurChoisi } from './ia/connexion.mjs';
import { choisir } from './ia/questions.mjs';
import { MATIERES } from './ia/assister.mjs';
import { preuve } from './ia/verifier.mjs';
import { ACTIONS, dansLaScene, elementsDeZone, lireZone, masquePolygone } from './correction/zone.mjs';

const [mode, dossier, fichier, ...reste] = process.argv.slice(2), ia = reste[reste.indexOf('--ia') + 1] === 'oui' && reste.includes('--ia') ? 'oui' : 'non';
const json = async nom => JSON.parse(await readFile(join(dossier, nom), 'utf8'));
const DEFAUTS = [
  { id: 'manque', texte: 'an object of the photo is missing in the 3D picture', action: 'rechercher' },
  { id: 'entrop', texte: 'the 3D picture has something that is not in the photo', action: 'retirer' },
  { id: 'forme', texte: 'an object has the wrong shape, size or place', action: 'rechercher' },
  { id: 'matiere', texte: 'the material or the colour is wrong', action: 'matiere' },
  { id: 'rien', texte: 'there is no real problem', action: null }
];

async function lire(points) {
  const photos = (await readdir(join(dossier, 'photo'))).filter(n => /\.(jpe?g|png)$/i.test(n));
  const photo = join(dossier, 'photo', photos[0]), image = await lireImage(photo, { largeurMax: 1600 }), inventaire = await json('inventaire.json'), masques = await json('masques.json'), scene = await json('scene.json');
  const zone = masquePolygone(points, masques[Object.keys(masques)[0]].w, masques[Object.keys(masques)[0]].h), elements = elementsDeZone(inventaire.elements, masques, zone);
  return { photo, image, inventaire, masques, scene, zone, elements, ids: dansLaScene(scene.elements, elements.map(e => e.id)).map(o => o.id) };
}

async function analyser(demande) {
  const points = lireZone(demande), d = await lire(points), { w, h } = d.zone, image = d.image.width === w && d.image.height === h ? d.image : await lireImage(d.photo, { largeurMax: w });
  const rendu = await lireImage(join(dossier, 'rendu.jpg')).catch(() => null), vue = preuve(image, d.zone, rendu);
  await ecrireJpeg(join(dossier, 'preuve-zone.jpg'), vue);
  let defaut = null, matiere = null, panne = null;
  if (ia === 'oui') {
    const f = await fournisseurChoisi();
    if (f.erreur) panne = f.erreur; else try {
      const demander = assistant(f), deux = (await encoderJpeg(vue, { coteMin: 640, coteMax: 1280 })).toString('base64');
      const r = await choisir(demander, 'Left: a photo. Right: a 3D reconstruction of the same zone. The user circled a problem (red box). What is the main problem?', DEFAUTS, [deux]);
      defaut = r.id;
      if (defaut === 'matiere') matiere = (await choisir(demander, 'What is the surface inside the red box of the left picture made of?', MATIERES, [deux])).id;
    } catch (e) { panne = e.message; }
  }
  return { elements: d.elements.map(e => ({ id: e.id, type: e.type })), ids: d.ids, preuve: 'preuve-zone.jpg', defaut, propose: DEFAUTS.find(x => x.id === defaut)?.action ?? null, matiere, matieres: MATIERES.map(m => m.id), ...(panne ? { assistant: panne } : {}) };
}

async function appliquer(demande) {
  const points = lireZone(demande), actions = (demande.actions ?? []).filter(a => ACTIONS.includes(a));
  if (!actions.length) throw new Error('Aucune correction demandée.');
  const matiere = actions.includes('matiere') ? MATIERES.find(m => m.id === demande.matiere)?.id : null;
  if (actions.includes('matiere') && !matiere) throw new Error('Choisissez la matière à appliquer.');
  const avant = await lire(points), anciennes = await json('corrections.json').catch(() => ({ zones: [] }));
  await writeFile(join(dossier, 'corrections.json'), JSON.stringify({ zones: [...anciennes.zones, { points, actions, ...(matiere ? { matiere } : {}) }] }));
  // Retirer seul ne demande aucun calcul ; la correction reste notée pour les suivants.
  if (actions.every(a => a === 'retirer')) return { retirer: avant.ids, ajouter: [] };
  await writeFile(join(dossier, 'scene-avant.json'), JSON.stringify(avant.scene));
  const code = await new Promise((fin, non) => {
    const enfant = spawn(process.execPath, [fileURLToPath(new URL('./cli.mjs', import.meta.url)), avant.photo, '--mode', 'approfondi', '--ia', ia, '--sortie', dossier], { stdio: 'inherit' });
    const arreter = () => enfant.kill('SIGTERM'); process.once('SIGTERM', arreter); enfant.on('error', non); enfant.on('close', fin);
  });
  if (code) { await rename(join(dossier, 'scene-avant.json'), join(dossier, 'scene.json')); throw new Error('Le moteur n’a pas pu refaire le calcul.'); }
  const apres = await lire(points);
  return { retirer: avant.ids, ajouter: dansLaScene(apres.scene.elements, apres.elements.map(e => e.id)) };
}

try {
  if (!['analyser', 'appliquer'].includes(mode) || !dossier || !fichier) throw new Error('Usage : node moteur/corriger.mjs analyser|appliquer <dossier> <demande.json> [--ia oui|non]');
  const demande = JSON.parse(await readFile(fichier, 'utf8')), resultat = await (mode === 'analyser' ? analyser : appliquer)(demande);
  await writeFile(join(dossier, `correction-${mode}.json`), JSON.stringify(resultat));
} catch (e) { console.error(e.message); process.exit(1); }
