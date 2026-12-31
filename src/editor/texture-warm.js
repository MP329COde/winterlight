// Textures d'une scène déjà ouverte : préparées dans des workers avant sa construction, au lieu de
// figer l'éditeur. Chaque ouverture relève ce que la scène a demandé.
import { planTextures, prefetchTextures, releasePrefetched } from '../textures.js';
import { sceneTexturePlan } from '../scene-textures.js';

const keyOf = id => `winterlight.editor.textures.${id}`;

export async function warmTextures(id, settings) {
  try {
    const seen = JSON.parse(localStorage.getItem(keyOf(id)));
    // Jamais ouverte ici : le relevé livré avec l'application.
    const plan = seen ? planTextures(seen.requests, seen.size, settings.textureQuality, seen.quality === settings.textureQuality)
      : sceneTexturePlan(id, settings.textureQuality);
    if (plan) await prefetchTextures(plan);
  } catch { /* relevé illisible ou workers indisponibles : générées à la construction */ }
}

export function rememberTextures(id, library) {
  releasePrefetched();
  if (!library) return;
  const { quality, size, requests } = library;
  try { localStorage.setItem(keyOf(id), JSON.stringify({ quality, size, requests })); } catch { /* stockage plein */ }
}
