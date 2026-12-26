// Classe de performance de l'appareil : 'weak', 'modest' ou 'capable'.
// Sert à choisir la qualité de rendu proposée par défaut.

// GPU connus pour être faibles : anciens Mali, PowerVR, VideoCore, Adreno 3xx à 5xx.
const GPU_FAIBLE = /Mali-4\d\d|Mali-T|Mali-G(31|51|52)|PowerVR|VideoCore|Adreno\D*[345]\d\d\b/i;
// Rendu logiciel, sans vrai GPU.
const RENDU_LOGICIEL = /swiftshader|llvmpipe/i;
// GPU d'entrée ou intermédiaires. Intel.*U?HD couvre "Intel HD" et "Intel UHD".
const GPU_MOYEN = /Mali|Adreno|Intel.*U?HD/i;

export function deviceTier({ tv = false, software = false, gpu = '', cores = 4, memory = null, maxTextureSize = 16384 } = {}) {
  // Cas faibles : télé, rendu logiciel, peu de mémoire, petites textures ou GPU ancien.
  if (tv || software) return 'weak';
  if (RENDU_LOGICIEL.test(gpu)) return 'weak';
  if (memory !== null && memory <= 2) return 'weak';
  if (maxTextureSize <= 4096) return 'weak';
  if (GPU_FAIBLE.test(gpu)) return 'weak';

  // Cas intermédiaires : mémoire moyenne, peu de cœurs ou GPU d'entrée.
  if (memory !== null && memory <= 4) return 'modest';
  if (cores <= 4) return 'modest';
  if (GPU_MOYEN.test(gpu)) return 'modest';

  return 'capable';
}
