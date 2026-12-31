// Textures procédurales demandées par chaque fond (relevé de tools/scene-textures.mjs), transposées à la
// qualité voulue : de quoi les faire calculer par les workers avant de construire la scène.
import data from './scene-textures.json' with { type: 'json' };
import { planTextures } from './textures.js';

export function sceneTexturePlan(id, quality) {
  const indices = data.scenes[id];
  if (!indices) return null;
  return planTextures(indices.map(index => data.requests[index]), data.size, quality, quality === data.textureQuality);
}
