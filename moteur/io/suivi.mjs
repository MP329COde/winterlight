// Suivi de progression d'un calcul, écrit dans <dossier>/etat.json.
// Aucune dépendance : Node 20+.

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';

const AVERTISSEMENT = 'La machine peut chauffer et consommer davantage pendant le calcul.';
const INTERVALLE_MS = 200;
const ESSAIS_RENAME = 5;
const ATTENTE_RENAME_MS = 20;
const CODES_RENAME_REESSAYABLES = new Set(['EPERM', 'EBUSY', 'EACCES']);

const attendre = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Écriture atomique : fichier temporaire unique dans le même dossier, puis rename.
export async function ecrireJson(chemin, valeur) {
  await mkdir(dirname(chemin), { recursive: true });
  const temporaire = `${chemin}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temporaire, JSON.stringify(valeur, null, 2) + '\n', 'utf8');
  for (let essai = 1; ; essai++) {
    try {
      await rename(temporaire, chemin);
      return;
    } catch (erreur) {
      // Sous Windows, le rename peut échouer si un lecteur tient le fichier : on réessaie.
      const reessayable = CODES_RENAME_REESSAYABLES.has(erreur.code) && essai < ESSAIS_RENAME;
      if (!reessayable) {
        await rm(temporaire, { force: true }).catch(() => {});
        throw erreur;
      }
      await attendre(ATTENTE_RENAME_MS);
    }
  }
}

// Renvoie la valeur JSON, ou null si le fichier est absent ou illisible.
export async function lireJson(chemin) {
  try {
    return JSON.parse(await readFile(chemin, 'utf8'));
  } catch {
    return null;
  }
}

export function creerSuivi({ dossier, etapes, materiel, horloge = Date.now }) {
  const fichier = join(dossier, 'etat.json');
  const poidsTotal = etapes.reduce((somme, e) => somme + e.poids, 0);
  const finies = new Set();
  let poidsFini = 0;
  let courante = null; // { id, nom, poids }
  let fraction = 0;
  let pourcent = 0;
  let debutMs = null;
  let derniereEcriture = -Infinity;
  let file = Promise.resolve();

  const trouver = (id) => {
    const etape = etapes.find((e) => e.id === id);
    if (!etape) throw new Error(`Étape inconnue : ${id}`);
    return etape;
  };

  // Calcule le pourcentage (entier, ne recule jamais, plafonné à 99 avant termine).
  const recalculer = () => {
    const poidsCourant = courante ? courante.poids * fraction : 0;
    const brut = poidsTotal > 0 ? ((poidsFini + poidsCourant) / poidsTotal) * 100 : 0;
    pourcent = Math.max(pourcent, Math.min(99, Math.floor(brut)));
  };

  const restant = () => {
    if (debutMs === null || pourcent < 3) return null;
    const ecoule = horloge() - debutMs;
    if (ecoule < 500) return null;
    return Math.round((ecoule / 1000) * (100 - pourcent) / pourcent);
  };

  // Les écritures sont mises en file pour ne jamais se chevaucher.
  const ecrire = (etat) => {
    const suite = file.then(() => ecrireJson(fichier, etat));
    file = suite.catch(() => {});
    return suite;
  };

  const etatCourant = (extra) => ({
    etape: courante ? courante.nom : null,
    pourcent,
    restant_s: restant(),
    fini: false,
    erreur: null,
    materiel,
    avertissement: AVERTISSEMENT,
    maj: new Date(horloge()).toISOString(),
    ...extra,
  });

  const publier = (extra) => {
    derniereEcriture = horloge();
    return ecrire(etatCourant(extra));
  };

  return {
    async debut(id) {
      const etape = trouver(id);
      if (debutMs === null) debutMs = horloge();
      courante = etape;
      fraction = 0;
      recalculer();
      return publier({});
    },

    async avance(id, f) {
      const etape = trouver(id);
      courante = etape;
      fraction = Math.min(1, Math.max(0, f));
      recalculer();
      const maintenant = horloge();
      // Au plus une écriture toutes les 200 ms, sauf fraction 1.
      if (fraction !== 1 && maintenant - derniereEcriture < INTERVALLE_MS) {
        return;
      }
      return publier({});
    },

    async fin(id) {
      const etape = trouver(id);
      if (!finies.has(id)) {
        finies.add(id);
        poidsFini += etape.poids;
      }
      // L'étape finie reste affichée jusqu'au début de la suivante.
      if (courante && courante.id === id) fraction = 0;
      recalculer();
      return publier({});
    },

    async termine() {
      pourcent = 100;
      return publier({ fini: true, erreur: null, restant_s: 0 });
    },

    async echec(message) {
      return publier({ fini: true, erreur: message, restant_s: null });
    },

    async annule() {
      return publier({ fini: true, erreur: 'Calcul annulé.', restant_s: null });
    },
  };
}

// Résultat mémorisé dans <dossier>/reprise/<id>.json, valable si la clé est identique.
export async function etapeReprise(dossier, id, cle, calcul) {
  const fichier = join(dossier, 'reprise', `${id}.json`);
  const memorise = await lireJson(fichier);
  if (memorise && memorise.cle === cle) {
    return { valeur: memorise.valeur, repris: true };
  }
  const valeur = await calcul();
  await ecrireJson(fichier, { cle, valeur });
  return { valeur, repris: false };
}
