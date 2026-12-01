// Niveaux d'affichage de l'éditeur : Simple, Avancé, Expert.
// Chaque panneau ou contrôle porte data-level="simple|advanced|expert" ; le mode choisi
// affiche son niveau et ceux du dessous. Fonctions pures (testées par npm test).

export const EDITOR_MODES = ['simple', 'advanced', 'expert'];
export const DEFAULT_EDITOR_MODE = 'simple';
export const EDITOR_MODE_KEY = 'winterlight.editor.mode';
export const EDITOR_MODE_LABELS = { simple: 'Simple', advanced: 'Avancé', expert: 'Expert' };
export const EDITOR_MODE_HELP = {
  simple: 'Placer, déplacer et supprimer les éléments, avec les réglages de base.',
  advanced: 'Ajoute la rotation et l’échelle précises, l’ambiance, la caméra du précalcul et l’atelier des modèles.',
  expert: 'Ajoute les paramètres bruts, l’export JSON et les identifiants.'
};

// Valeur inconnue, absente ou illisible : retour au mode par défaut.
export function normalizeEditorMode(value) {
  return EDITOR_MODES.includes(value) ? value : DEFAULT_EDITOR_MODE;
}

// Niveaux visibles pour un mode : Avancé affiche simple et avancé, Expert tout.
export function visibleLevels(mode) {
  const index = EDITOR_MODES.indexOf(normalizeEditorMode(mode));
  return EDITOR_MODES.slice(0, index + 1);
}

export function isLevelVisible(level, mode) {
  return visibleLevels(mode).includes(level);
}

// Lecture et écriture tolérantes (stockage absent, plein ou bloqué : mode par défaut).
export function readEditorMode(storage) {
  try { return normalizeEditorMode(storage?.getItem(EDITOR_MODE_KEY)); } catch { return DEFAULT_EDITOR_MODE; }
}

export function writeEditorMode(storage, mode) {
  try { storage?.setItem(EDITOR_MODE_KEY, normalizeEditorMode(mode)); return true; } catch { return false; }
}
