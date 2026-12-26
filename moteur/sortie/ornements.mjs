// Couleurs des décors natifs tirées des pixels de la photo : palette du sapin décoré, papier du cadeau.
// Tables copiées de l'application (src/christmas-tree.js, src/textile-decor.js) : le fichier scène n'accepte que ces noms et ces numéros.
// Quatre papiers (numéros 0 à 3) : couleur de fond et couleur d'accent, en RVB.
const PAPIERS = [[[107, 9, 10], [219, 168, 82]], [[11, 46, 28], [230, 219, 194]], [[153, 117, 77], [133, 18, 15]], [[15, 23, 56], [209, 214, 230]]];

const enRgb = n => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const plusProche = (c, teintes) => Math.min(...teintes.map(t => distance(c, t)));
const ecart = (pixels, teintes) => pixels.reduce((t, c) => t + plusProche(c, teintes), 0) / pixels.length;

// Pixels d'un masque, sous-échantillonnés à environ 2000 points.
function echantillon(photo, masque) {
  let total = 0; for (let k = 1; k < masque.plages.length; k += 2) total += masque.plages[k];
  const pas = Math.max(1, Math.floor(total / 2000)), out = []; let n = 0;
  for (let k = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i++) {
    if (n++ % pas) continue; const j = 3 * i; out.push([photo.data[j], photo.data[j + 1], photo.data[j + 2]]);
  }
  return out;
}

// Palette du sapin. La lumière chaude d'une pièce dore tout : on ne quitte le rouge et or que pour une teinte que cette lumière ne
// peut pas produire (bleu, rose froid) ou pour des décors franchement blancs. Les boules vertes ne se distinguent pas du feuillage.
export function paletteDuSapin(photo, masque) {
  if (!photo || !masque) return null;
  const decor = echantillon(photo, masque).filter(([r, g, b]) => !(g > r && g > b * 1.1) && Math.max(r, g, b) > 60);
  if (decor.length < 20) return null;
  const part = f => decor.filter(f).length / decor.length;
  if (part(([r, g, b]) => b > r * 1.25 && b >= g) > .12) return 'royal';
  if (part(([r, g, b]) => r > 150 && g > 100 && b > g * 1.02 && r > g * 1.2) > .12) return 'rose';
  if (part(([r, g, b]) => Math.min(r, g, b) > 165 && Math.max(r, g, b) - Math.min(r, g, b) < 45) > .3) return 'nordic';
  return 'classic';
}

// Papier du cadeau : le numéro (0 à 3) dont le fond et l'accent sont les plus proches des pixels du cadeau.
export function papierDuCadeau(photo, masque) {
  if (!photo || !masque) return null;
  const pixels = echantillon(photo, masque);
  if (pixels.length < 20) return null;
  let meilleur = 0, score = Infinity;
  PAPIERS.forEach((teintes, n) => { const s = ecart(pixels, teintes); if (s < score) { score = s; meilleur = n; } });
  return meilleur;
}
