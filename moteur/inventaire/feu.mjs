// Un brasero est souvent détouré avec ses flammes. Elles sont un élément à part : la vasque reprend son seul contour, du bord au pied. Module pur.
import { aire, cadre, commun, compresser, decompresser, moins, morceaux } from './masques.mjs';

export function vasquesSansFlammes(elements) {
  const feux = elements.filter(e => e.type === 'flammes');
  for (const e of elements) if (e.type === 'brasero') for (const f of feux) {
    if (commun(e.masque, f.masque) < .4 * aire(f.masque)) continue; const [, y0, , y1] = cadre(e.masque), { w, h } = e.masque;
    // Le bord est au début des rangées larges ; ce qui reste au-dessus, une frange de flammes, n'est pas la vasque.
    const m = decompresser(moins(e.masque, f.masque)), plein = decompresser(e.masque), large = y => { let a = w, b = -1; for (let x = 0; x < w; x++) if (plein[y * w + x]) { a = Math.min(a, x); b = x; } return b - a + 1; }, L = []; for (let y = y0; y < y1; y++) L.push(large(y));
    const max = Math.max(...L), bord = y0 + L.findIndex(l => l > .7 * max); if (bord > y0 + .75 * (y1 - y0)) continue; m.fill(0, 0, bord * w);
    const reste = morceaux(compresser(m, w, h), 1).sort((a, b) => aire(b) - aire(a))[0]; if (!reste || aire(reste) < .3 * aire(e.masque)) continue; e.masque = reste; e.aire = aire(reste);
  }
}
