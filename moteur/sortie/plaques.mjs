// La neige qui ne couvre qu'une partie d'un toit : chaque plaque vue sur la photo devient une mince couche posée sur le pan, à sa
// vraie forme et à sa vraie place, séparée et modifiable. Module pur.
import { compresser, contour, decompresser, morceaux } from '../inventaire/masques.mjs';
import { percerPlan } from '../modele/exterieur.mjs';
import { repere } from '../modele/poteaux.mjs';

const lin = v => { const x = v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }, lum = (d, i) => .2126 * lin(d[3 * i]) + .7152 * lin(d[3 * i + 1]) + .0722 * lin(d[3 * i + 2]);

const dedans = (c, x, y) => { let d = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) if (c[i][1] > y !== c[j][1] > y && x < (c[j][0] - c[i][0]) * (y - c[i][1]) / (c[j][1] - c[i][1]) + c[i][0]) d = !d; return d; };

// Seuil qui sépare au mieux deux clartés (méthode d'Otsu) ; un reflet du ciel sur la tôle reste ainsi du côté du toit.
export function separer(valeurs, cases = 64) {
  const h = new Array(cases).fill(0); for (const v of valeurs) h[Math.min(cases - 1, Math.floor(v * cases))]++; const n = valeurs.length, somme = h.reduce((s, c, i) => s + c * i, 0); let a = 0, sa = 0, max = -1, k = 0;
  for (let i = 0; i < cases - 1; i++) { a += h[i]; sa += h[i] * i; if (!a || a === n) continue; const d = sa / a - (somme - sa) / (n - a), v = a * (n - a) * d * d; if (v > max) { max = v; k = i; } } return (k + 1) / cases;
}

// Le bois d'un plancher enneigé se lit entre les plaques : la neige, rendue à part, ne doit pas l'éclaircir une seconde fois.
// neige : couleur '#rrggbb' du sol enneigé. Rend la teinte médiane des pixels nettement plus sombres qu'elle, ou null s'il y en a trop peu
// ou si rien n'est enneigé.
export function teinteSansNeige(masque, photo, neige) {
  if (!masque || !neige) return null; const { w, h } = masque, s = .64 * lum([1, 3, 5].map(i => parseInt(neige.slice(i, i + 2), 16)), 0), bits = decompresser(masque), W = photo.width, H = photo.height, vus = []; let n = 0;
  for (let i = 0; i < bits.length; i += 3) { if (!bits[i]) continue; n++; const j = Math.floor((Math.floor(i / w) + .5) / h * H) * W + Math.floor((i % w + .5) / w * W); if (lum(photo.data, j) <= s) vus.push([photo.data[3 * j], photo.data[3 * j + 1], photo.data[3 * j + 2]]); }
  return vus.length > n * .25 && vus.length < n * .95 ? [0, 1, 2].map(k => vus.map(v => v[k]).sort((a, b) => a - b)[vus.length >> 1]) : null;
}

// pan : { points } en unités du modèle ; rend [{ points }], contours 3D dans le plan du pan, relevés de `epaisseur`.
export function plaquesNeige(pan, masque, { photo, inventaire, vue, autres = [], epaisseur = .03, max = 6 }) {
  const n = inventaire.elements.filter(e => e.type === 'neige au sol').sort((a, b) => b.aire - a.aire)[0]; if (!n || !masque) return [];
  const { w, h } = masque, c = [1, 3, 5].map(i => parseInt(n.couleur.slice(i, i + 2), 16)), bits = new Uint8Array(w * h), W = photo.width, H = photo.height;
  // Le masque d'un toit évite souvent la neige posée dessus : on cherche dans tout le pan reconstruit, sur la maison, là où il est le plus proche de l'œil.
  const q = repere(pan.points), haut = q.n[1] > 0 ? q.n : q.n.map(v => -v), coin = p => vue.pixel([p[0], p[1] - 1, p[2]]), tour = pan.points.map(coin); if (tour.some(p => !p)) return [];
  const toit = decompresser(masque), sol = inventaire.elements.filter(e => e.type === 'maison' && inventaire.masques[e.id]).map(e => decompresser(inventaire.masques[e.id])), devant = autres.map(a => ({ r: repere(a.points), t: a.points.map(coin) })).filter(a => a.t.every(Boolean)), loin = (n, o, u, v) => { const p = percerPlan(vue, [u, v], n, o); return p ? Math.hypot(...p) : Infinity; };
  const fond = c[0] / Math.max(1, c[2]), blanc = i => photo.data[3 * i] / Math.max(1, photo.data[3 * i + 2]) > .84 * fond, x = tour.map(p => p[0] / W * w), y = tour.map(p => p[1] / H * h), zone = [];
  for (let v = Math.max(0, Math.floor(Math.min(...y))); v < Math.min(h, Math.max(...y)); v++) for (let u = Math.max(0, Math.floor(Math.min(...x))); u < Math.min(w, Math.max(...x)); u++) {
    const i = v * w + u, a = (u + .5) / w * W, b = (v + .5) / h * H; if (!toit[i] && !sol.some(s => s[i]) || !dedans(tour, a, b)) continue;
    const d = loin(haut, q.centre, a, b); if (devant.some(o => dedans(o.t, a, b) && loin(o.r.n, o.r.centre, a, b) < d)) continue; zone.push([i, Math.sqrt(lum(photo.data, i))]);
  }
  // La neige est blanche : elle a la teinte du sol enneigé, les quatre cinquièmes de sa clarté, et se détache nettement du reste de ce toit.
  if (zone.length < 40) return []; const vus = zone.map(z => z[1]), seuil = Math.max(.8 * Math.sqrt(lum(c, 0)), separer(vus), 1.3 * vus.slice().sort((a, b) => a - b)[Math.floor(vus.length * .4)]); for (const [i, v] of zone) if (v > seuil && blanc(i)) bits[i] = 1;
  // Les nervures de la tôle percent la neige : on referme les fentes de quelques pixels avant de lire les contours.
  const r = Math.max(1, Math.round(w * .002)), passe = (b, val) => { for (const [dx, dy] of [[1, 0], [0, 1]]) { const o = b.slice(); for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) { const i = y * w + x; if (b[i] === val) continue; for (let d = -r; d <= r; d++) if (b[i + d * dx + d * dy * w] === val) { o[i] = val; break; } } b = o; } return b; }, plein = passe(passe(bits, 1), 0);
  return morceaux(compresser(plein, w, h), w * h * .0002).slice(0, max).map(m => contour(m, 1.2).map(([x, y]) => percerPlan(vue, [x / w * W, y / h * H], haut, q.centre)).filter(Boolean).map(p => p.map((v, k) => v + haut[k] * epaisseur))).filter(l => l.length > 3).map(points => ({ points }));
}
