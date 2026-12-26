// Garde de démarrage : compte les démarrages commencés sans être terminés.
// Sert à repérer qu'une scène 3D a planté au chargement lors de la visite précédente.
// Ne lève jamais d'exception, même si le stockage est absent ou défaillant.

export function createBootGuard(storage, key = 'winterlight.boot.v1') {
  // Lecture tolérante : absent, illisible ou non entier positif => 0.
  function failures() {
    try {
      if (!storage) return 0;
      const raw = storage.getItem(key);
      if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return 0;
      const n = Number(raw);
      return Number.isSafeInteger(n) && n >= 0 ? n : 0;
    } catch {
      return 0;
    }
  }

  // Un démarrage commence : on incrémente le compteur.
  function begin() {
    try {
      if (storage) storage.setItem(key, String(failures() + 1));
    } catch {
      // Stockage indisponible : on ignore.
    }
  }

  // Le démarrage a réussi : on remet le compteur à zéro.
  function succeed() {
    try {
      if (storage) storage.removeItem(key);
    } catch {
      // Stockage indisponible : on ignore.
    }
  }

  return { failures, begin, succeed };
}
