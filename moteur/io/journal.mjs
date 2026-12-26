// Journal des actions : une ligne JSON par action dans actions.jsonl, images dans etapes/.
import { mkdir, writeFile, readdir, unlink, appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ecrireJpeg } from './image.mjs';

const MOTIF_ETAPE = /^\d{3,}\.jpg$/;

// Borne une valeur dans [min, max].
const borner = (v, min, max) => Math.min(max, Math.max(min, v));

// Arrondi à 1 décimale, bornes 0..1000 (coordonnées en millièmes).
const millieme = (v) => borner(Math.round(v * 10) / 10, 0, 1000);

// Renvoie les coordonnées en millièmes de l'image, arrondies et bornées.
export function enMillieme([x, y], width, height) {
  return [(x / width) * 1000, (y / height) * 1000];
}

// Crée le journal dans `dossier` : remet à zéro actions.jsonl et supprime les anciennes étapes.
export async function creerJournal({ dossier, horloge = Date.now, ecrire = ecrireJpeg }) {
  const dossierEtapes = join(dossier, 'etapes');
  const fichierActions = join(dossier, 'actions.jsonl');
  await mkdir(dossierEtapes, { recursive: true });
  await writeFile(fichierActions, '');
  for (const nom of await readdir(dossierEtapes)) {
    if (MOTIF_ETAPE.test(nom)) await unlink(join(dossierEtapes, nom));
  }

  const debut = horloge();
  let numeroImage = 0;
  // Chaîne des écritures : une action à la fois, dans l'ordre des appels.
  let file = Promise.resolve();

  // Place une tâche en file ; un échec ne bloque pas les suivantes.
  function enFile(tache) {
    const resultat = file.then(tache);
    file = resultat.catch(() => {});
    return resultat;
  }

  return {
    action(etape, texte, { detail, boite, traits, element, image, note } = {}) {
      return enFile(async () => {
        const ligne = {
          t: Math.round((horloge() - debut) / 10) / 100,
          etape,
          action: texte,
        };
        if (detail !== undefined) ligne.detail = detail;
        if (boite !== undefined) ligne.boite = boite.map(millieme);
        if (traits !== undefined) {
          ligne.traits = traits
            .filter((trait) => trait.every(Number.isFinite))
            .map((trait) => trait.map(millieme));
        }
        if (element !== undefined) ligne.element = element;
        if (image !== undefined) {
          const nom = String(numeroImage + 1).padStart(3, '0') + '.jpg';
          await ecrire(join(dossierEtapes, nom), image, 82);
          numeroImage += 1;
          ligne.image = `etapes/${nom}`;
        }
        if (note !== undefined) ligne.note = Math.round(borner(note, 0, 100));
        await appendFile(fichierActions, JSON.stringify(ligne) + '\n');
      });
    },

    // Attend que toutes les actions déjà demandées soient écrites.
    async vider() {
      await file;
    },
  };
}
