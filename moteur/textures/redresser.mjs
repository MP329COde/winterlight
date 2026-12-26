// Une surface plane de la photo, vue de face, à l'échelle en mètres, avec les pixels vraiment visibles, le pas et le sens des planches.
// Module pur, sans dépendance. plan { origine, u, v } : origine en unités de scène, u et v unitaires (v vers le haut).
// vue { rayon(x, y), pixel(point) } : celle du moteur (caméra à l'origine). metre : unités de scène par mètre.
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const non = raison => ({ matiere: null, raison });
const COTE_MAX = 1024;

export function redresser({ photo, masque, plan, vue, metre = 1 }) {
  if (!plan) return non('surface courbe : redressement plan impossible');
  const { width: W, height: H, data } = photo, { origine: o, u, v } = plan, n = cross(u, v);
  const bits = new Uint8Array(masque.w * masque.h);
  for (let i = 0; i < masque.plages.length; i += 2) bits.fill(1, masque.plages[i], masque.plages[i] + masque.plages[i + 1]);
  // le masque peut être à une autre taille que la photo
  const vu = (x, y) => bits[Math.min(masque.h - 1, y * masque.h / H | 0) * masque.w + Math.min(masque.w - 1, x * masque.w / W | 0)];

  // Étendue de la surface : les rayons des pixels du masque, coupés par le plan.
  const as = [], bs = []; let total = 0, rasant = 0;
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    if (!vu(x, y)) continue;
    total++;
    const r = vue.rayon(x + .5, y + .5), den = dot(r, n);
    if (Math.abs(den) / Math.hypot(...r) < .12) { rasant++; continue; }
    const t = dot(o, n) / den;
    if (t <= 0) continue;
    const q = [r[0] * t - o[0], r[1] * t - o[1], r[2] * t - o[2]];
    as.push(dot(q, u)); bs.push(dot(q, v));
  }
  if (total < 100) return non('surface trop petite sur la photo');
  if (as.length < total * .5) return non(rasant > total * .5 ? 'surface vue trop en biais' : 'surface derrière la caméra');
  as.sort((p, q) => p - q); bs.sort((p, q) => p - q);
  const q_ = (l, p) => l[Math.floor(p * (l.length - 1))];
  const a0 = q_(as, .002), a1 = q_(as, .998), b0 = q_(bs, .002), b1 = q_(bs, .998), la = (a1 - a0) / metre, lb = (b1 - b0) / metre;
  if (!(la > .05 && lb > .05)) return non('surface trop étroite');

  // Définition : celle de la photo sur la surface, sans l'agrandir inutilement.
  let px = Math.sqrt(total * 4 / (la * lb));
  px = Math.min(px * 1.3, COTE_MAX / Math.max(la, lb));
  const w = Math.max(8, Math.round(la * px)), h = Math.max(8, Math.round(lb * px));
  const image = { data: new Uint8Array(w * h * 3), w, h }, valide = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = a0 + (i + .5) / w * (a1 - a0), b = b1 - (j + .5) / h * (b1 - b0);
    const p = vue.pixel([0, 1, 2].map(k => o[k] + u[k] * a + v[k] * b));
    if (!p) continue;
    const x = p[0] - .5, y = p[1] - .5;
    if (x < 0 || y < 0 || x > W - 1 || y > H - 1 || !vu(Math.round(x), Math.round(y))) continue;
    const x0 = x | 0, y0 = y | 0, x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), fx = x - x0, fy = y - y0;
    for (let c = 0; c < 3; c++) {
      const g = (xx, yy) => data[(yy * W + xx) * 3 + c];
      image.data[(j * w + i) * 3 + c] = Math.round((g(x0, y0) * (1 - fx) + g(x1, y0) * fx) * (1 - fy) + (g(x0, y1) * (1 - fx) + g(x1, y1) * fx) * fy);
    }
    valide[j * w + i] = 1;
  }
  const px_par_m = w / la;
  const mesure = mesurerPas(image, valide, px_par_m), rondin = mesure.sens === 'horizontal' ? mesurerRondins(image, valide, px_par_m) : 0;
  return { image, valide, px_par_m, taille_m: [la, lb], ...mesure, profil: rondin ? 'rondins' : null, pas_rondin_m: rondin || null };
}

// Joints : lignes plus sombres que leur voisinage, répétées. On lit un profil par colonne (lames verticales) puis par rangée.
export function mesurerPas(image, valide, px_par_m) {
  const { data, w, h } = image;
  const lum = i => .2126 * data[i * 3] + .7152 * data[i * 3 + 1] + .0722 * data[i * 3 + 2];
  const essai = vertical => {
    const N = vertical ? w : h, M = vertical ? h : w, profil = new Float64Array(N), vus = new Int32Array(N);
    const r = Math.max(2, Math.round(.04 * px_par_m));
    for (let j = 0; j < M; j++) {
      const at = k => vertical ? j * w + k : k * w + j;
      for (let i = 0; i < N; i++) {
        if (!valide[at(i)]) continue;
        let s = 0, c = 0;
        for (let d = -r; d <= r; d++) { const k = i + d; if (k >= 0 && k < N && valide[at(k)]) { s += lum(at(k)); c++; } }
        profil[i] += Math.max(0, s / c - lum(at(i))); vus[i]++;
      }
    }
    const x = [];
    for (let i = 0; i < N; i++) if (vus[i] > M * .2) x.push([i, profil[i] / vus[i]]);
    if (x.length < 16) return null;
    const m = x.reduce((s, p) => s + p[1], 0) / x.length;
    const corr = lag => { let s = 0, e1 = 0, e2 = 0, c = 0; for (let i = 0; i + lag < N; i++) if (f[i] === f[i] && f[i + lag] === f[i + lag]) { s += f[i] * f[i + lag]; e1 += f[i] ** 2; e2 += f[i + lag] ** 2; c++; } return c > 12 ? s / (Math.sqrt(e1 * e2) || 1) : 0; };
    const force = Math.sqrt(x.reduce((t, p) => t + (p[1] - m) ** 2, 0) / x.length);
    if (force < 1) return null; // moins d’un niveau de gris : aucun joint
    const f = new Float64Array(N).fill(NaN); for (const [i, val] of x) f[i] = val;
    // Les joints : sommets nets du profil. Le pas est leur écart médian ; de vraies lames ne sont pas parfaitement régulières.
    const pics = [];
    for (let i = 2; i < N - 2; i++) if (f[i] > m + .5 * force && [-2, -1, 1, 2].every(d => !(f[i + d] > f[i]) && !(d < 0 && f[i + d] === f[i]))) pics.push(i);
    const ecarts = [];
    for (let k = 1; k < pics.length; k++) { const e = pics[k] - pics[k - 1]; let plein = true; for (let i = pics[k - 1]; i <= pics[k]; i++) if (f[i] !== f[i]) plein = false; if (plein && e <= .7 * px_par_m) ecarts.push(e); }
    if (ecarts.length < 4) return null;
    ecarts.sort((p, q) => p - q);
    const med = ecarts[ecarts.length >> 1], proches = ecarts.filter(e => Math.abs(e - med) <= Math.max(1, .3 * med));
    return { pas_m: proches.reduce((p, q) => p + q, 0) / proches.length / px_par_m, force, regularite: proches.length / ecarts.length };
  };
  // Des lames creusent le profil dans un seul sens : on compare les deux.
  const V = essai(true), H_ = essai(false);
  const [sens, c, autre] = (V?.force ?? 0) >= (H_?.force ?? 0) ? ['vertical', V, H_] : ['horizontal', H_, V];
  // Une poutre, un balcon ou le bord d'une baie marquent le profil bien plus que des joints : le fil de toute la
  // surface, loin de ces bords, a le dernier mot quand il est franc.
  const fil = sensDuFil(image, valide, px_par_m);
  if (fil > 1.5 || fil < 1 / 1.5) {
    const choisi = fil > 1 ? 'vertical' : 'horizontal', p = fil > 1 ? V : H_, fiable = p && p.regularite >= .4;
    return { pas_m: fiable ? p.pas_m : null, sens: choisi, net: fiable ? p.regularite : 0 };
  }
  if (!c || c.force < 1.4 * (autre?.force ?? 0) || c.regularite < .4) return { pas_m: null, sens: null, net: 0 };
  return { pas_m: c.pas_m, sens, net: c.regularite };
}

// Rapport des écarts de clarté entre voisins, en travers et en long, à plus de 5 cm de tout pixel caché ; les bords
// les plus forts sont plafonnés. Plus grand que 1 : le fil est vertical. 1 quand trop peu de surface reste.
function sensDuFil({ data, w, h }, valide, px_par_m) {
  const lum = i => .2126 * data[i * 3] + .7152 * data[i * 3 + 1] + .0722 * data[i * 3 + 2], e = Math.max(1, Math.round(.05 * px_par_m));
  const travers = [], long = [];
  for (let y = e; y < h - e; y++) for (let x = e; x < w - e; x++) {
    const i = y * w + x;
    if (!(valide[i] && valide[i - e] && valide[i + e] && valide[i - e * w] && valide[i + e * w])) continue;
    travers.push(Math.abs(lum(i + 1) - lum(i - 1))); long.push(Math.abs(lum(i + w) - lum(i - w)));
  }
  if (travers.length < 400) return 1;
  const moyenne = l => { const tries = Float64Array.from(l).sort(), plafond = tries[Math.floor(.85 * tries.length)]; return l.reduce((s, v) => s + Math.min(v, plafond), 0) / l.length; };
  return (moyenne(travers) + .5) / (moyenne(long) + .5);
}

// Des rondins couchés : leur ventre rond donne, de haut en bas, une ondulation ample et presque sinusoïdale de 14 à
// 45 cm. Des planches n'ont que des joints fins, et une ombre portée ne se répète pas. Rend le pas en mètres, ou 0.
export function mesurerRondins({ data, w, h }, valide, px_par_m) {
  // clarté médiane de chaque rangée assez vue
  const rang = Array.from({ length: h }, (_, y) => {
    const l = [];
    for (let x = 0; x < w; x++) { const i = y * w + x; if (valide[i]) l.push(data[3 * i] * .2126 + data[3 * i + 1] * .7152 + data[3 * i + 2] * .0722); }
    return l.length > Math.max(6, .08 * w) ? l.sort((a, b) => a - b)[l.length >> 1] : NaN;
  });
  // tendance lente retirée, écart rapporté au niveau local
  const R = Math.round(.3 * px_par_m), f = rang.map((x, y) => {
    let s = 0, c = 0;
    for (let d = Math.max(0, y - R); d <= Math.min(h - 1, y + R); d++) if (rang[d] === rang[d]) { s += rang[d]; c++; }
    return x === x ? (x - s / c) / (s / c + 8) : NaN;
  });
  const vus = f.filter(x => x === x), ampleur = Math.sqrt(vus.reduce((s, x) => s + x * x, 0) / (vus.length || 1));
  if (!(ampleur >= .11)) return 0;
  const lien = lag => {
    let s = 0, a = 0, b = 0, c = 0;
    for (let y = 0; y + lag < h; y++) if (f[y] === f[y] && f[y + lag] === f[y + lag]) { s += f[y] * f[y + lag]; a += f[y] ** 2; b += f[y + lag] ** 2; c++; }
    return c > 12 ? s / Math.sqrt(a * b || 1) : -1;
  };
  let pas = 0, fort = .28;
  for (let d = Math.max(4, Math.round(.14 * px_par_m)); d <= Math.min(h >> 1, Math.round(.45 * px_par_m)); d++) { const c = lien(d); if (c > fort && c >= lien(d - 1) && c >= lien(d + 1)) { pas = d; fort = c; } }
  if (!pas) return 0;
  // part de la première harmonique dans le profil replié : forte pour un arrondi, faible pour des joints en trait
  const sommes = Array.from({ length: pas }, () => [0, 0]);
  f.forEach((x, y) => { if (x === x) { sommes[y % pas][0] += x; sommes[y % pas][1]++; } });
  const profil = sommes.map(([s, c]) => c ? s / c : 0), moyenne = profil.reduce((a, b) => a + b, 0) / pas;
  let cos = 0, sin = 0, total = 0;
  profil.forEach((x, k) => { cos += (x - moyenne) * Math.cos(2 * Math.PI * k / pas); sin += (x - moyenne) * Math.sin(2 * Math.PI * k / pas); total += (x - moyenne) ** 2; });
  return 2 * (cos * cos + sin * sin) / pas / (total || 1) >= .5 ? pas / px_par_m : 0;
}

// Plan d'un sol, d'un tapis ou d'un plateau, à partir de la seule caméra et du masque.
// Repère de la vue du moteur : caméra à l'origine, à 1 unité au-dessus du sol (œil supposé à 1,6 m, donc metre = 1 / 1,6).
// niveau : hauteur de la surface au-dessus du sol, en unités de scène (0 pour le sol, 0,3 pour une table basse environ).
// u et v suivent les axes du bâtiment : v s'éloigne de la caméra, u va vers la droite de l'image.
export function planSol({ vue, masque, largeur, hauteur, niveau = 0 }) {
  let sx = 0, sy = 0, c = 0;
  for (let i = 0; i < masque.plages.length; i += 2) for (let k = masque.plages[i]; k < masque.plages[i] + masque.plages[i + 1]; k++) { sx += k % masque.w; sy += k / masque.w | 0; c++; }
  if (!c) return null;
  const x = (sx / c + .5) * largeur / masque.w, y = (sy / c + .5) * hauteur / masque.h, r = vue.rayon(x, y), t = (niveau - 1) / r[1];
  if (!(t > 0)) return null; // le masque est à hauteur d'horizon ou au-dessus : ce n'est pas une surface vue de dessus
  const origine = [r[0] * t, niveau - 1, r[2] * t];
  const v = Math.abs(r[0]) > Math.abs(r[2]) ? [Math.sign(r[0]), 0, 0] : [0, 0, Math.sign(r[2])];
  return { origine, u: [-v[2] || 0, 0, v[0] || 0], v };
}
