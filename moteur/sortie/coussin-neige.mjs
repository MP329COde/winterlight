// La neige posée sur la main courante d'un garde-corps, quand la photo l'y montre : un coussin arrondi qui suit la lisse.
// Module pur ; positions en mètres.
import { decompresser } from '../inventaire/masques.mjs';

// Part des colonnes du garde-corps dont le haut porte de la neige : une bande de pixels clairs et non jaunes, à cheval sur le bord supérieur du masque.
export function neigeSurLisse(photo, masque, neige) {
  if (!photo || !masque || !neige) return 0; const { w, h } = masque, W = photo.width, H = photo.height, bits = decompresser(masque), d = photo.data;
  const seuil = .8 * (.3 * neige[0] + .59 * neige[1] + .11 * neige[2]), dessus = Math.round(h * .025), dessous = Math.round(h * .012), pas = Math.max(1, Math.round(w / 300));
  let n = 0, c = 0;
  for (let x = 0; x < w; x += pas) {
    let y = 0; while (y < h && !bits[y * w + x]) y++; if (y >= h) continue; n++; let clairs = 0, total = 0;
    for (let v = Math.max(0, y - dessus); v < Math.min(h, y + dessous); v++) { const i = 3 * (Math.floor(v * H / h) * W + Math.floor(x * W / w)); total++; if (.3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2] > seuil && d[i + 2] > d[i] - 8) clairs++; }
    if (clairs > total * .35) c++;
  }
  return n ? c / n : 0;
}

// points : la ligne au pied du garde-corps ; hauteur : celle de sa lisse. Rend les triangles du coussin.
export function coussinNeige(points, hauteur, { large = .15, haut = .085 } = {}) {
  const triangles = [], profil = Array.from({ length: 6 }, (_, i) => { const a = Math.PI * i / 5; return [-Math.cos(a) * large / 2, Math.sin(a) * haut]; });
  for (let s = 1; s < points.length; s++) {
    const a = points[s - 1], b = points[s], dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz); if (L < .02) continue;
    const cote = [-dz / L, dx / L], n = Math.max(1, Math.round(L / .25));
    // Épaisseur un peu irrégulière, la même d'un calcul à l'autre : elle dépend de la place le long de la lisse.
    const section = j => { const t = j / n, p = a.map((v, k) => v + (b[k] - v) * t), g = 1 + .18 * Math.sin(7.3 * (p[0] + p[2])) + .1 * Math.sin(17.1 * (p[0] - p[2])); return profil.map(([u, v]) => [p[0] + cote[0] * u * (.9 + .1 * g), p[1] + hauteur + .012 + v * g, p[2] + cote[1] * u * (.9 + .1 * g)]); };
    for (let j = 0; j < n; j++) {
      const p = section(j), q = section(j + 1);
      for (let i = 0; i < 5; i++) triangles.push([p[i], p[i + 1], q[i + 1]], [p[i], q[i + 1], q[i]]);
    }
    const [p, q] = [section(0), section(n)]; for (let i = 1; i < 5; i++) triangles.push([p[0], p[i + 1], p[i]], [q[0], q[i], q[i + 1]]);
  }
  // Chaque face regarde vers le dehors : la normale du dessus monte.
  const monte = ([a, b, c]) => (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  return triangles.reduce((s, t) => s + monte(t), 0) < 0 ? triangles.map(([a, b, c]) => [a, c, b]) : triangles;
}
