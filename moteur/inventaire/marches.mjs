// Un escalier de côté est souvent vu avec ses rampes. Or il ne dépasse jamais le plancher où il arrive : son masque s'arrête au pied du garde-corps voisin,
// et l'inventaire garde à part (avec_rampes) la boîte entière et la tête de la rampe, qui disent jusqu'où il s'ouvre. Module pur.
import { aire, cadre, compresser, decompresser } from './masques.mjs';

export function sansRampes(elements) {
  const gardes = elements.filter(e => e.type === 'garde-corps');
  for (const e of elements) if (e.type === 'escalier') {
    const [x0, y0, x1, y1] = cadre(e.masque), { w, h } = e.masque, H = y1 - y0, L = x1 - x0, pres = .012 * w;
    // Sa rampe : dans sa largeur, et elle descend avec lui.
    if (!gardes.some(g => { const [a, b, c, d] = cadre(g.masque); return a > x0 - pres && c < x1 + pres && c - a > .4 * L && d > y1 - .15 * H && b < y0 + .3 * H; })) continue;
    let sol = null; for (const g of gardes) { const [a, b, c, d] = cadre(g.masque), gauche = Math.abs(c - x0) < pres; if (!gauche && Math.abs(a - x1) >= pres || d > y1 - .2 * H || Math.abs(b - y0) > .3 * H) continue;
      // Pied du garde-corps, lu à son bout du côté de l'escalier.
      const m = decompresser(g.masque), n = Math.max(3, Math.round((c - a) * .12)), l = []; for (let i = 0; i < n; i++) { const x = gauche ? c - 1 - i : a + i; for (let y = d; y >= b; y--) if (m[y * w + x]) { l.push(y); break; } } if (l.length > n / 2) sol = l.sort((p, q) => p - q)[l.length >> 1]; }
    if (sol === null || sol < y0 + .2 * H || sol > y1 - .25 * H) continue;
    const m = decompresser(e.masque), tete = []; for (let y = y0; y <= y0 + .05 * H; y++) for (let x = x0; x < x1; x++) if (m[y * w + x]) tete.push(x); m.fill(0, 0, sol * w); const reste = compresser(m, w, h); if (aire(reste) < .15 * aire(e.masque)) continue;
    e.avec_rampes = { cadre: [x0, y0, x1, y1], tete: tete.sort((p, q) => p - q)[tete.length >> 1] }; e.masque = reste; e.aire = aire(reste);
  }
}
