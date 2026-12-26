// Un poteau sombre qui passe devant une façade est souvent coupé à mi-hauteur par la segmentation. Il continue tant que la photo montre, dans son
// prolongement, la même couleur avec un bord net d'un côté au moins ; une poutre ou un toit, sans bord vertical, l'arrête. Module pur.
import { aire, cadre, compresser, decompresser } from './masques.mjs';

const milieu = l => l.slice().sort((a, b) => a - b)[l.length >> 1];
export function prolongerPoteaux(elements, photo) {
  const { width: W, height: H, data } = photo;
  for (const e of elements) if (e.type === 'poteau' && e.masque.w === W && e.masque.h === H) {
    const [x0, y0, x1, y1] = cadre(e.masque), h = y1 - y0, m = decompresser(e.masque), rangs = []; if (h < 4 * (x1 - x0) || y0 < 3) continue;
    for (let y = y0; y < y1; y++) { let a = -1, b = -1; for (let x = x0; x < x1; x++) if (m[y * W + x]) { if (a < 0) a = x; b = x; } if (a >= 0) rangs.push([y, a, b + 1]); } if (rangs.length < 12) continue;
    // Bords lus dans le tiers haut, sans le bout arrondi du masque.
    const l = rangs.slice(Math.round(rangs.length * .06), Math.round(rangs.length * .35)), g = milieu(l.map(r => r[1])), d = milieu(l.map(r => r[2])), large = d - g; if (large < 4) continue;
    const moyen = (y, a, b) => { const c = [0, 0, 0]; let n = 0; for (let x = Math.max(0, Math.round(a)); x < Math.min(W, Math.round(b)); x++, n++) for (let k = 0; k < 3; k++) c[k] += data[3 * (y * W + x) + k]; return n ? c.map(v => v / n) : null; }, ecart = (p, q) => p && q ? Math.hypot(...p.map((v, k) => v - q[k])) : 0;
    const coeur = y => moyen(y, g + large * .25, d - large * .25), ref = [0, 1, 2].map(k => milieu(l.map(r => coeur(r[0])[k]))), bord = Math.max(3, large * .5), marge = Math.max(1, large * .2); let haut = y0, faux = 0;
    for (let y = y0 - 1; y >= 0; y--) { const c = coeur(y), net = Math.max(ecart(c, moyen(y, g - marge - bord, g - marge)), ecart(c, moyen(y, d + marge, d + marge + bord))) > 22; if (net && ecart(c, ref) < 26) { haut = y; faux = 0; } else if (++faux > Math.max(3, large * .4)) break; }
    if (y0 - haut < .06 * h) continue; for (let y = haut; y < y0 + Math.round(h * .06); y++) m.fill(1, y * W + g, y * W + d); e.masque = compresser(m, W, H); e.aire = aire(e.masque);
  }
}
