// Compare le rendu à la photo, élément par élément : part commune et écart entre les bords, en pixels. Module pur.
import { aire, cadre, decompresser } from '../inventaire/masques.mjs';

// Distance de chaque pixel au plus proche pixel à 1, à quelques centièmes près (chanfrein 5 × 5 en deux passages).
export function distances(bits, w, h) {
  const d = new Float32Array(w * h).fill(1e9), a = 1, b = Math.SQRT2, c = Math.sqrt(5), sens = [[-1, 0, a], [0, -1, a], [-1, -1, b], [1, -1, b], [-2, -1, c], [2, -1, c], [-1, -2, c], [1, -2, c]];
  for (let i = 0; i < d.length; i++) if (bits[i]) d[i] = 0;
  for (const s of [1, -1]) for (let k = 0; k < w * h; k++) { const i = s > 0 ? k : w * h - 1 - k, x = i % w, y = (i - x) / w; for (const [dx, dy, p] of sens) { const u = x + dx * s, v = y + dy * s; if (u >= 0 && v >= 0 && u < w && v < h && d[v * w + u] + p < d[i]) d[i] = d[v * w + u] + p; } }
  return d;
}
export function bord(bits, w, h) { const r = new Uint8Array(w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (bits[i] && (!x || !y || x === w - 1 || y === h - 1 || !bits[i - 1] || !bits[i + 1] || !bits[i - w] || !bits[i + w])) r[i] = 1; return r; }

// masque : plages ; rendu : Uint8Array w × h ; visible : pixels à compter (1), les autres sont ignorés des deux côtés.
export function comparerElement(masque, rendu, visible = null) {
  const { w: W, h: H } = masque, A = decompresser(masque); let x0 = W, y0 = H, x1 = 0, y1 = 0, na = 0, nb = 0, n = 0, ax = 0, ay = 0, bx = 0, by = 0;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const a = A[i], b = rendu[i]; if (!a && !b || visible && !visible[i]) continue; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (a) { na++; ax += x; ay += y; } if (b) { nb++; bx += x; by += y; } if (a && b) n++; }
  const r = { iou: na + nb - n ? n / (na + nb - n) : 0, precision: nb ? n / nb : 0, rappel: na ? n / na : 0, ecart_bord: null, decalage: null }; if (!na || !nb) return r;
  // Bords mesurés dans la seule zone utile.
  const w = x1 - x0 + 3, h = y1 - y0 + 3, a = new Uint8Array(w * h), b = new Uint8Array(w * h);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x, k = (y - y0 + 1) * w + x - x0 + 1; if (visible && !visible[i]) continue; a[k] = A[i]; b[k] = rendu[i]; }
  const ba = bord(a, w, h), bb = bord(b, w, h), da = distances(ba, w, h), db = distances(bb, w, h); let s = 0, t = 0, u = 0, v = 0;
  for (let i = 0; i < ba.length; i++) { if (ba[i]) { s += db[i]; t++; } if (bb[i]) { u += da[i]; v++; } }
  return { ...r, ecart_bord: (s / t + u / v) / 2, decalage: [bx / nb - ax / na, by / nb - ay / na] };
}

// ids : numéro d'objet par pixel (-1 : vide) ; objets : id texte de chaque numéro. La forme cachée par un autre objet
// du rendu ne compte pas contre l'élément : ces pixels sont ignorés si la photo aussi y montre un autre élément.
export function comparerScene(masques, ids, objets, w, h, rang = null) {
  const elements = {}, absents = []; let somme = 0, poids = 0; const num = new Map(objets.map((o, i) => [o, i]));
  for (const [id, m] of Object.entries(masques)) {
    const k = num.get(id), rendu = new Uint8Array(w * h); let n = 0; if (k !== undefined) for (let i = 0; i < ids.length; i++) if (ids[i] === k) { rendu[i] = 1; n++; }
    if (!n) absents.push(id); elements[id] = comparerElement(m, rendu, rang?.(id) ?? null); const p = Math.sqrt(aire(m)); somme += elements[id].iou * p; poids += p;
  }
  return { elements, moyenne: poids ? somme / poids : 0, absents };
}
export { cadre };
