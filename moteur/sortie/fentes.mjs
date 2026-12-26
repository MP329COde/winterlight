// Fentes de la glace, lues sur la photo : des lignes claires, fines, dans le masque de l'eau.
// Un pixel est une fente s'il est plus clair que ses deux voisins à 3 pixels sur un même axe, de SEUIL ou plus :
// une ligne fine l'est sur l'axe qui la traverse ; le bord d'une tache claire ne l'est sur aucun axe.
// Rend la part des pixels de l'eau qui sont une fente, ou null sans photo ni masque de même taille, et pour une glace claire
// (givrée) : elle garde l'aspect glacé, seule une glace sombre peut être un miroir lisse.
import { decompresser } from '../inventaire/masques.mjs';

const SEUIL = 22, ECART = 3, SOMBRE = 100;

// Part des pixels de l'eau qui sont une fente claire.
export function fentes(photo, masque) {
  if (!photo?.data || !masque || masque.w !== photo.width || masque.h !== photo.height) return null;
  const W = photo.width, H = photo.height, dans = decompresser(masque), L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = .3 * photo.data[3 * i] + .59 * photo.data[3 * i + 1] + .11 * photo.data[3 * i + 2];
  let total = 0, lignes = 0;
  for (let y = ECART; y < H - ECART; y++) for (let x = ECART; x < W - ECART; x++) {
    const i = y * W + x; if (!dans[i]) continue; total++;
    const c = L[i], axeX = Math.max(L[i - ECART], L[i + ECART]), axeY = Math.max(L[i - ECART * W], L[i + ECART * W]);
    if (c - Math.min(axeX, axeY) > SEUIL) lignes++;
  }
  // Clarté médiane de l'eau : au-delà de SOMBRE, la glace est givrée ou enneigée.
  let clairs = 0; for (let i = 0; i < W * H; i++) if (dans[i] && L[i] > SOMBRE) clairs++;
  if (clairs > total / 2) return null;
  return total ? lignes / total : null;
}

// Part de fentes au-delà de laquelle la glace est fissurée (en dessous : glace lisse). Une photo qui n'en montre que quelques-unes reste lisse.
export const FENTES_MIN = .02;
