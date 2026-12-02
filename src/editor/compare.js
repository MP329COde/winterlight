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

// Mode curseur : l'avant à gauche d'une ligne verticale, l'après à droite. Lecture seule comme la bascule.
export function createSplitState() {
  return Object.freeze({ on: false, cursor: .5 });
}

/** Vrai si le mode curseur est actif. */
export function isSplitOn(state) {
  return !!state.on;
}

/** Active ou désactive le mode curseur ; le curseur revient au milieu à chaque activation. */
export function setSplitOn(state, on) {
  const next = !!on;
  if (next === state.on) return state;
  return Object.freeze({ on: next, cursor: next ? .5 : state.cursor });
}

/** Position du curseur bornée entre 0 (tout à droite) et 1 (tout à gauche). NaN : position inchangée. */
export function setCursor(state, value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return state;
  const cursor = Math.min(1, Math.max(0, number));
  return cursor === state.cursor ? state : Object.freeze({ ...state, cursor });
}

/** Position du curseur (0..1) pour un pointeur en x, sur une zone commençant en left et large de width. */
export function cursorFromPointer(x, left, width) {
  if (!(width > 0)) return 0.5;
  return Math.min(1, Math.max(0, (x - left) / width));
}

/** Valeur CSS de clip-path qui ne garde que la partie gauche (avant) d'une image jusqu'au curseur. */
export function splitClip(cursor) {
  const right = (100 - Math.min(1, Math.max(0, cursor)) * 100).toFixed(2);
  return `inset(0 ${right}% 0 0)`;
}

/** Vrai si la scène ne doit pas être modifiée (avant affiché, ou mode curseur actif). */
export function isReadOnly(compare, split) {
  return isShowingBefore(compare) || isSplitOn(split);
}
