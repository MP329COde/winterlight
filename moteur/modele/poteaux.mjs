// Dehors, le pied d'un poteau est souvent caché par le garde-corps qu'il traverse : il se tient alors dans le plan
// de ce garde-corps, du plancher jusqu'au toit. Module pur ; unité : hauteur de caméra, œil en [0, 1, 0].
import { percer } from './piece.mjs';

// Si la photo l'arrête juste à la main courante, c'est que la rambarde passe devant : il est alors posé derrière elle, à `recul`.
// gardes : [{ boite, plan: { axe, valeur } }] ; pos : place actuelle [x, z] ou null. Rend { x, y, z, h } ou null.
export function dansGardeCorps({ boite, gardes, pos, plancher, vue, W, H, recul = 0 }) {
  const [x0, y0, x1, y1] = boite, u = (x0 + x1) / 2, choix = [];
  for (const g of gardes) {
    const b = g.boite, ecart = Math.max(0, b[0] - u, u - b[2]), { axe } = g.plan, valeur = g.plan.valeur + (recul && ecart === 0 && Math.abs(y1 - b[1]) < 10 ? Math.sign(g.plan.valeur) * recul : 0);
    // Le bas visible du poteau est à la hauteur du garde-corps sur la photo, ou descend jusqu'au plancher devant lui.
    if (y1 < b[1] - 15 || y1 > b[3] + 15 || y0 > b[1]) continue;
    const haut = percer(vue, [u / 1000 * W, y0 / 1000 * H], axe, valeur); if (!haut) continue;
    const rapport = pos ? Math.abs(Math.log(Math.hypot(haut[0], haut[2]) / Math.hypot(...pos))) : 0; if (rapport > .4) continue;
    choix.push({ haut, note: rapport + (ecart > 12 ? .15 + ecart / 1000 : 0) });
  }
  const c = choix.sort((a, b) => a.note - b.note)[0]; if (!c || c.haut[1] - plancher < .3) return null;
  return { x: c.haut[0], y: plancher, z: c.haut[2], h: c.haut[1] - plancher };
}

// Hauteur du dessous d'un pan de toit au-dessus du point [x, z] ; null si le pan ne le couvre pas.
export function sousToit({ n, centre, points }, epaisseur, [x, z]) {
  let s = 0; for (let i = 0; i < points.length; i++) { const a = points[i], b = points[(i + 1) % points.length], v = (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]); if (Math.abs(v) < 1e-9) continue; if (s && Math.sign(v) !== s) return null; s = Math.sign(v); }
  return Math.abs(n[1]) < .2 ? null : centre[1] - (n[0] * (x - centre[0]) + n[2] * (z - centre[2])) / n[1] - epaisseur / Math.abs(n[1]);
}

// Plan d'un pan donné par ses sommets : normale (méthode de Newell) et centre.
export function repere(points) {
  const n = [0, 0, 0]; points.forEach((a, i) => { const b = points[(i + 1) % points.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); });
  const L = Math.hypot(...n) || 1; return { points, n: n.map(v => v / L), centre: [0, 1, 2].map(k => points.reduce((s, p) => s + p[k], 0) / points.length) };
}

// points : pan déduit [faîte, égout, égout, faîte] ; poteaux : volumes. Rend les points prolongés jusqu'au poteau dont la pente touche le sommet, ou null.
export function jusquAuPoteau(points, poteaux, metre) {
  const ys = points.map(p => p[1]), haut = Math.max(...ys), bas = Math.min(...ys), H = points.filter(p => p[1] > (haut + bas) / 2), B = points.filter(p => p[1] <= (haut + bas) / 2); if (H.length !== 2 || B.length !== 2) return null;
  const k = Math.abs(H[0][0] - B[0][0]) > Math.abs(H[0][2] - B[0][2]) ? 0 : 2, l = 2 - k, u0 = H[0][k], u1 = B[0][k], s = Math.sign(u1 - u0), pente = (haut - bas) / Math.abs(u1 - u0), w = points.map(p => p[l]); let fin = null;
  for (const v of poteaux) { const u = k === 0 ? v.x : v.z, a = k === 0 ? v.z : v.x, d = s * (u - u1); if (d < .2 * metre || d > 2.2 * metre || a < Math.min(...w) - .5 * metre || a > Math.max(...w) + .5 * metre) continue; const y = bas - pente * d; if (Math.abs(y - (v.y + v.h)) > .5 * metre) continue; if (!fin || d > fin.d) fin = { d: d + (k === 0 ? v.l : v.p) / 2, y: bas - pente * (d + (k === 0 ? v.l : v.p) / 2) }; }
  return fin && points.map(p => { if (p[1] > (haut + bas) / 2) return p; const q = p.slice(); q[k] = u1 + s * fin.d; q[1] = fin.y; return q; });
}

// Hauteur du dessous du toit que ce poteau rejoint d'après la photo, ou null. Le toit peut passer jusqu'à 40 cm à côté.
// Hauteur du dessous du toit au-dessus d'un poteau (ou juste à côté), null s'il n'y en a pas.
export function sousLePan(p, pans, metre, max = 4) {
  const top = p.y + p.h, m = .9 * metre; return pans.flatMap(t => { const r = repere(t.points), y = [.0, .33, .66, 1].flatMap(k => [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [.7, -.7], [-.7, .7], [-.7, -.7]].map(([a, b]) => [a * m * k, b * m * k])).map(([a, b]) => sousToit(r, t.epaisseur, [p.x + a, p.z + b])).filter(v => v !== null); return y.length ? [Math.min(...y)] : []; }).filter(y => y > top + .02 * metre && y < top + max * metre).sort((a, b) => a - b)[0] ?? null;
}
export function rejoindre(p, pans, { vue, photo, metre, couleur, ecart = 48 }) {
  const top = p.y + p.h, c = pans.flatMap(t => { const r = repere(t.points), m = .4 * metre, y = [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]].map(([a, b]) => sousToit(r, t.epaisseur, [p.x + a, p.z + b])).filter(v => v !== null); return y.length ? [Math.min(...y)] : []; }).filter(y => y > top + .15 * metre && y < top + 2.6 * metre).sort((a, b) => a - b)[0]; if (c === undefined) return null;
  let bons = 0; const n = 16; for (let i = 0; i < n; i++) { const q = vue.pixel([p.x, top + (c - top) * (i + .5) / n - 1, p.z]); if (!q) return null; const x = Math.floor(q[0]), y = Math.floor(q[1]); let proche = false; for (let d = -6; d <= 6 && !proche; d += 2) { if (x + d < 0 || y < 0 || x + d >= photo.width || y >= photo.height) continue; const j = 3 * (y * photo.width + x + d); proche = Math.hypot(...[0, 1, 2].map(k => photo.data[j + k] - couleur[k])) < ecart; } if (proche) bons++; }
  return bons >= n * .75 ? c : null;
}

// Poteaux sous un plancher : leur tête visible est le dessous du plancher, leur pied visible la hauteur du sol à cet endroit.
// Hauteur la plus répandue du bas de la planche de rive : tout du long, il est au même niveau. bas : hauteurs lues colonne par colonne.
export function basDeRive(bas, y, metre) {
  const l = bas.filter(b => b > .1 * metre && y - b > .06 * metre && y - b < .7 * metre); let mieux = []; for (const b of l) { const v = l.filter(c => Math.abs(c - b) < .035 * metre); if (v.length > mieux.length) mieux = v; } return mieux.length >= Math.max(4, bas.length * .25) ? mieux.reduce((a, b) => a + b, 0) / mieux.length : null;
}
// tetes, pied : hauteurs lues sur la photo ; y : dessus du plancher. Rend l'épaisseur du plancher, ou null si rien de plausible.
export function epaisseurVue(y, tetes, metre) { const l = tetes.map(t => y - t).filter(e => e > .06 * metre && e < .7 * metre).sort((a, b) => a - b); return l.length ? (l[(l.length - 1) >> 1] + l[l.length >> 1]) / 2 : null; }
// Distance du bord d'un plancher (contour [x, -z]) le long d'un regard, vu de dessus, ou null s'il passe à côté.
export function bordDevant(contour, r) {
  const L = Math.hypot(r[0], r[2]), dx = r[0] / L, dz = -r[2] / L, l = contour.map((a, i) => { const b = contour[(i + 1) % contour.length], ex = b[0] - a[0], ez = b[1] - a[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) return null; const t = (a[0] * ez - a[1] * ex) / den, s = (a[0] * dz - a[1] * dx) / den; return t > 0 && s >= 0 && s <= 1 ? t : null; }).filter(t => t !== null); return l.length ? Math.min(...l) : null;
}
