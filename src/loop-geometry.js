// Panneau « Scènes à télécharger » : calculs sans DOM (testés dans test/loop-cache.test.js).
/** Valeur du sélecteur de scène qui affiche cette boucle. */
export const sceneValue = entry => entry.scene === 'photo' ? `photo:${entry.settings?.photoIndex ?? 0}` : entry.scene;
export const totalSize = entries => entries.reduce((sum, entry) => sum + (Number(entry.bytes) || 0), 0);
/** Case voisine dans la grille, pour les flèches de la télécommande. */
export function moveFocus(rects, index, key) {
  const from = rects[index]; if (!from) return 0;
  const cx = r => r.left + r.width / 2, cy = r => r.top + r.height / 2;
  let best = index, score = Infinity;
  rects.forEach((rect, i) => {
    if (i === index) return;
    const dx = cx(rect) - cx(from), dy = cy(rect) - cy(from);
    const [ahead, aside] = { ArrowRight: [dx, dy], ArrowLeft: [-dx, dy], ArrowDown: [dy, dx], ArrowUp: [-dy, dx] }[key] ?? [0, 0];
    if (ahead <= 4) return;
    const cost = ahead + Math.abs(aside) * 3;
    if (cost < score) { score = cost; best = i; }
  });
  return best;
}
