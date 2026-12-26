// Aléa reproductible, partagé par la dispersion et les compositions de l'assistant (sans dépendance au DOM).
// Générateur pseudo-aléatoire déterministe (mulberry32) et hachage de graine.
function hashSeed(...parts) {
  let h = 2166136261 >>> 0;
  for (const char of parts.join('|')) { h ^= char.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}
export function createRandom(seed) {
  let a = hashSeed(seed) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
