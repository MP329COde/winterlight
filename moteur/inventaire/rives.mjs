// Sous une balustrade, la rive du balcon : la segmentation nomme souvent « balcon » la seule balustrade, et oublie la poutre qui la porte. Module pur.
import { cadre, commun, aire, compresser, decompresser } from './masques.mjs';

const milieu = l => l.slice().sort((a, b) => a - b)[l.length >> 1];
// Pied d'une balustrade, colonne par colonne, sans les creux entre barreaux : [[x, y, hauteur]].
function pieds(masque) {
  const { w, h } = masque, b = decompresser(masque), [x0, , x1] = cadre(masque), haut = [], bas = [], r = Math.max(2, Math.round(w * .006));
  for (let x = x0; x <= x1; x++) { let a = -1, z = -1; for (let y = 0; y < h; y++) if (b[y * w + x]) { if (a < 0) a = y; z = y; } haut.push(a); bas.push(z); }
  const large = f => bas.map((_, i) => { let v = null; for (let j = Math.max(0, i - r); j <= Math.min(bas.length - 1, i + r); j++) if (bas[j] >= 0) v = v === null ? f(j) : f === bout ? Math.max(v, f(j)) : Math.min(v, f(j)); return v; }), bout = j => bas[j], cime = j => haut[j], B = large(bout), T = large(cime);
  return B.flatMap((y, i) => y === null ? [] : [[x0 + i, y, y - T[i]]]);
}
// Hauteur de la rive en pixels : la plus nette marche du clair au sombre, parallèle au pied, entre un quart et 1,1 fois la hauteur de la balustrade. null si rien de net.
export function hauteurRive(masque, photo) {
  const P = pieds(masque), { width: W, height: H, data } = photo; if (P.length < 20) return null; const marge = Math.floor(P.length * .04), l = P.slice(marge, P.length - marge), h = milieu(l.map(p => p[2])); if (h < 12) return null;
  const L = (x, y) => { const j = 3 * (Math.min(H - 1, Math.max(0, y)) * W + x); return .2126 * data[j] + .7152 * data[j + 1] + .0722 * data[j + 2]; }; let mieux = null;
  for (let k = Math.ceil(h * .25); k <= h * 1.1; k++) { const v = l.filter(([, y]) => y + k + 2 < H).map(([x, y]) => (L(x, y + k - 1) + L(x, y + k - 2) - L(x, y + k + 1) - L(x, y + k + 2)) / 2); if (v.length < l.length * .8) break; const m = milieu(v); if (m > 8 && v.filter(q => q > 6).length >= .55 * v.length && (!mieux || m > mieux.m)) mieux = { k, m }; }
  return mieux?.k ?? null;
}
// Chaque balcon réduit à sa balustrade reçoit sa rive.
export function rivesDeBalcon(elements, photo) {
  for (const e of elements) if (e.type === 'balcon') {
    const g = elements.find(o => o.type === 'garde-corps' && commun(o.masque, e.masque) > .7 * aire(e.masque)); if (!g) continue; const a = cadre(e.masque), c = cadre(g.masque); if (a[3] - c[3] > .15 * (c[3] - c[1])) continue; // la rive est déjà dans le masque
    const k = hauteurRive(g.masque, photo); if (!k) continue; const { w, h } = e.masque, b = decompresser(e.masque); for (const [x, y] of pieds(g.masque)) for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + k); v++) b[v * w + x] = 1; e.masque = compresser(b, w, h); e.aire = aire(e.masque);
  }
}
