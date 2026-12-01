// Sapins de base des scènes forêt et nuit : instances d'un InstancedMesh par espèce
// (« conifer:<modèle> »), groupées par étage (stand 0 : premier plan, 1 : arrière-plan).
// Module pur : aucune dépendance à three.js ni au DOM (utilisé par l'éditeur, la scène et les tests).
//
// Une instance est adressée par { species, stand, index } : son rang dans l'InstancedMesh.
// Le rang est stable tant que la génération procédurale de la scène (graine fixe) ne change pas.
// Convertie en élément « conifer » (même position, hauteur et orientation), elle est masquée
// par une entrée de la liste « hiddenBase » des données de scène.

export const SPECIES_PATTERN = /^conifer:[a-z0-9-]{1,40}$/;
export const MAX_STAND = 9;
export const MAX_INDEX = 99999;

// Clé texte stable d'une instance (utile pour les sélections et les comparaisons).
export function baseTreeKey({ species, stand, index }) {
  return `${species}/${stand}/${index}`;
}

// Entrée valide ou null (espèce, étage et rang entiers dans leurs bornes).
export function cleanHiddenEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const { species, stand, index } = entry;
  if (typeof species !== 'string' || !SPECIES_PATTERN.test(species)) return null;
  if (!Number.isInteger(stand) || stand < 0 || stand > MAX_STAND) return null;
  if (!Number.isInteger(index) || index < 0 || index > MAX_INDEX) return null;
  return { species, stand, index };
}

// Ajoute une instance à la liste des masquées (sans doublon, ordre stable) ; renvoie une nouvelle liste.
export function addHidden(list, entry) {
  const clean = cleanHiddenEntry(entry);
  if (!clean) return list;
  const key = baseTreeKey(clean);
  if (list.some(item => baseTreeKey(item) === key)) return list;
  return [...list, clean];
}

// Retire une instance de la liste des masquées ; renvoie une nouvelle liste.
export function removeHidden(list, entry) {
  const key = baseTreeKey(entry);
  return list.filter(item => baseTreeKey(item) !== key);
}

// Ensemble des clés masquées, pour une recherche rapide lors de l'application à la scène.
export function hiddenKeys(list = []) {
  return new Set(list.map(item => baseTreeKey(item)));
}

// Élément « conifer » équivalent à une instance de base : position, orientation (lacet) et
// hauteur reprises de la matrice d'instance (format column-major, comme InstancedMesh.getMatrixAt).
// La largeur et l'inclinaison du fût sont régénérées par l'élément : léger écart de forme.
export function coniferElementFromInstance(matrix, { id, model }) {
  const m = matrix;
  const height = m[5];
  // Colonne X normalisée : (cos, 0, -sin) pour une rotation autour de Y, même mise à l'échelle.
  const length = Math.hypot(m[0], m[1], m[2]) || 1;
  const yaw = Math.atan2(-m[2] / length, m[0] / length);
  const round = value => Math.round(value * 1000) / 1000;
  return {
    id, type: 'conifer',
    position: [round(m[12]), round(m[13]), round(m[14])],
    rotation: [0, round(yaw * 180 / Math.PI), 0],
    scale: [1, 1, 1],
    params: { model, height: round(Math.max(.4, Math.min(8, height))) }
  };
}
