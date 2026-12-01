// Comparaison « avant / après » de la vue 3D de l'éditeur. Fonctions pures : aucun DOM, aucun moteur.
// « avant » = dernier fichier enregistré (instantané), « après » = document courant.
// L'avant est affiché tant que la touche B ou le bouton « Avant / après » est maintenu.

export function createCompareState() {
  return Object.freeze({ held: false });
}

/** Touche B ou bouton maintenu : true à l'appui, false au relâchement. */
export function setHeld(state, held) {
  const next = !!held;
  return next === state.held ? state : Object.freeze({ ...state, held: next });
}

/** Vrai si la vue doit montrer l'état enregistré. */
export function isShowingBefore(state) {
  return !!state.held;
}

/** Libellé du mode courant : « before » ou « after ». */
export function compareLabel(state) {
  return isShowingBefore(state) ? 'before' : 'after';
}

/** Instantané indépendant d'un document (copie profonde, jamais partagée avec l'éditeur). */
export function snapshotScene(doc) {
  return doc == null ? null : JSON.parse(JSON.stringify(doc));
}

/**
 * Document à afficher : une copie de l'enregistré (avant) ou le document courant (après).
 * Ne modifie ni saved ni current.
 */
export function sceneToShow(state, { saved, current }) {
  return isShowingBefore(state) ? snapshotScene(saved) : current;
}

/** Vrai si la bascule impose une reconstruction complète (forêt de base, arbres retirés). */
export function needsRebuild(before, after) {
  return JSON.stringify(before?.hiddenBase ?? []) !== JSON.stringify(after?.hiddenBase ?? []);
}
