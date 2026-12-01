// Rotation automatique des fonds parmi les favoris : un fond par heure ou par jour.
// Déterministe (même heure ou même jour → même fond, même après un redémarrage) ; les
// « Décors d’hiver » favoris comptent pour leurs 16 compositions, parcourues une à une.
export const ROTATION_MODES = ['off', 'hourly', 'daily'];
const PERIOD = { hourly: 3600e3, daily: 86400e3 };

// Liste des fonds candidats : [{ scene, photoIndex? }].
export function rotationPool(favorites, photoCount = 16) {
  return favorites.flatMap(scene => scene === 'photo'
    ? Array.from({ length: photoCount }, (_, photoIndex) => ({ scene, photoIndex }))
    : [{ scene }]);
}

// Fond de la période en cours, ou null (rotation coupée, moins de deux fonds).
// now : date locale ; la période quotidienne change à minuit local.
export function rotationPick(favorites, mode, now = new Date(), photoCount = 16) {
  if (!PERIOD[mode]) return null;
  const pool = rotationPool(favorites, photoCount);
  if (pool.length < 2) return null;
  const local = now.getTime() - now.getTimezoneOffset() * 60e3;
  const period = Math.floor(local / PERIOD[mode]);
  // Mélange stable : les fonds ne défilent pas toujours dans l'ordre de la liste.
  const index = Math.abs(Math.imul(period, 2654435761) >>> 0) % pool.length;
  return pool[index];
}

// Délai (ms) avant le prochain changement de période.
export function nextRotation(mode, now = new Date()) {
  if (!PERIOD[mode]) return null;
  const local = now.getTime() - now.getTimezoneOffset() * 60e3;
  return PERIOD[mode] - (local % PERIOD[mode]);
}
