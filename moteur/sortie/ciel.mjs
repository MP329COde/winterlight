// Teintes du ciel : zénith (haut), horizon (bande basse) et lueur (pixels les plus chauds de la bande basse).
const mediane = (v) => { v.sort((a, b) => a - b); const n = v.length, m = n >> 1; return n ? (n % 2 ? v[m] : (v[m - 1] + v[m]) / 2) : 0; };
const moyenne = (v) => v.reduce((s, x) => s + x, 0) / v.length;
const hex = (c) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
const parCanal = (liste, f) => [0, 1, 2].map((ch) => f(liste.map((c) => c[ch])));

export function teintesCiel(photo, masque) {
  const { w, plages } = masque, d = photo.data;
  let total = 0;
  for (let p = 1; p < plages.length; p += 2) total += plages[p];
  if (total < 200) return null;
  // Un pixel sur cinq du masque : ligne y et trois canaux.
  const pts = [];
  let n = 0;
  for (let p = 0; p < plages.length; p += 2)
    for (let k = 0; k < plages[p + 1]; k++, n++) {
      if (n % 5) continue;
      const i = plages[p] + k, o = i * 3;
      pts.push({ y: Math.floor(i / w), c: [d[o], d[o + 1], d[o + 2]] });
    }
  const ys = pts.map((q) => q.y).sort((a, b) => a - b);
  const y10 = ys[Math.floor(ys.length * 0.1)], y90 = ys[Math.floor(ys.length * 0.9)];
  const haut = pts.filter((q) => q.y <= y10).map((q) => q.c);
  const bas = pts.filter((q) => q.y >= y90).map((q) => q.c);
  const chauds = [...bas].sort((a, b) => (b[0] - b[2]) - (a[0] - a[2])).slice(0, Math.max(1, Math.ceil(bas.length * 0.15)));
  return { zenith: hex(parCanal(haut, mediane)), horizon: hex(parCanal(bas, mediane)), lueur: hex(parCanal(chauds, moyenne)) };
}

const versLin = v => { const x = v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }, versSrgb = x => 255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055);
const ecrire = c => hex(c.map(x => Math.min(255, versSrgb(Math.max(0, x)))));
// Part de l'horizon, du zénith et de la lueur dans une direction : la formule du ciel de Winterlight (src/sky.js).
export function parts([x, y, z]) {
  const n = Math.hypot(x, y, z), h = Math.max(0, y / n), t = h ** .45, p = Math.hypot(x, z) || 1, c = Math.max(0, (.6 * x - z) / p / Math.hypot(.6, 1));
  return [1 - t, t, c ** 3 * Math.exp(-6 * h)];
}
// L'affichage « neutral » de Winterlight retranche une petite part de chaque couleur et resserre les tons très clairs (au-dessus de 0,76) ;
// viennent ensuite la chaleur générale et le contraste. La couleur à donner au ciel pour qu'il s'affiche comme sur la photo est l'inverse exact de ces étapes.
export const avantAffichage = (contraste, chaleur = 0) => c => {
  const f = [1 + .12 * chaleur, 1 + .015 * chaleur, 1 - .14 * chaleur]; const e = c.map((v, k) => Math.max(0, ((v / 255 - .5) / contraste + .5) / f[k] * 255)), k = Math.min(1, 244 / Math.max(...e));
  // Un ton que l'écran ne peut plus atteindre baisse un peu, d'un bloc : mieux vaut un ciel à peine moins clair qu'un ciel devenu blanc.
  let l = e.map(v => versLin(v * k)); const N = Math.max(...l);
  if (N > .76) { const pic = .0576 / (1 - N) + .52, g = 1 - 1 / (.15 * (pic - N) + 1); l = l.map(v => Math.max(0, (Math.min(N, v) - N * g) / (1 - g)) * pic / N); }
  const m = Math.min(...l), x = m < .04 ? Math.sqrt(m / 6.25) : m + .04; return l.map(v => v + x - m);
};
// La photo ne montre qu'une tranche du ciel : on cherche les trois teintes qui, passées dans cette formule, la redonnent au mieux.
// Moindres carrés positifs, canal par canal ; l'erreur est relative, pour que les bleus sombres comptent autant que l'horizon clair.
export function ajusterCiel(photo, masque, vue, lire = c => c.map(versLin)) {
  const { w, plages } = masque; let total = 0; for (let p = 1; p < plages.length; p += 2) total += plages[p]; if (total < 200) return null;
  const pas = Math.max(1, Math.floor(total / 4000)), A = Array.from({ length: 3 }, () => [0, 0, 0]), B = Array.from({ length: 3 }, () => [0, 0, 0]); let n = 0;
  for (let p = 0; p < plages.length; p += 2) for (let k = 0; k < plages[p + 1]; k++, n++) {
    if (n % pas) continue; const i = plages[p] + k, c = lire([0, 1, 2].map(j => photo.data[3 * i + j])), q = parts(vue.rayon(i % w + .5, Math.floor(i / w) + .5)), g = 1 / (.02 + (c[0] + c[1] + c[2]) / 3) ** 2;
    for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) A[a][b] += g * q[a] * q[b]; for (let j = 0; j < 3; j++) B[a][j] += g * q[a] * c[j]; }
  }
  const T = Array.from({ length: 3 }, () => [0, 0, 0]), trace = A[0][0] + A[1][1] + A[2][2];
  // Rappel vers la teinte moyenne : ce que la photo montre à peine (le zénith, la lueur dos au couchant) reste plausible.
  const rappel = trace * .004, moyen = [0, 1, 2].map(j => (B[0][j] + B[1][j]) / (A[0][0] + 2 * A[0][1] + A[1][1]));
  for (let j = 0; j < 3; j++) for (let tour = 0; tour < 600; tour++) for (let a = 0; a < 3; a++) { let r = B[a][j] + (a < 2 ? rappel * moyen[j] : 0); for (let b = 0; b < 3; b++) if (b !== a) r -= A[a][b] * T[b][j]; T[a][j] = Math.max(0, Math.min(1, r / (A[a][a] + rappel))); }
  return { horizon: ecrire(T[0]), zenith: ecrire(T[1]), lueur: ecrire(T[2]) };
}
