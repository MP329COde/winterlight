// Des rondins équarris ou des madriers ne sont pas ronds : leur profil n'a pas la sinusoïde d'un rondin, mais leurs assises, larges, se répètent
// de haut en bas. Des planches sont plus étroites ; une ombre portée ne se répète pas deux fois. Module pur.
// { image: { data, w, h }, valide, px_par_m } : la surface redressée. Rend le pas des assises en mètres (0,24 à 0,45), ou 0.
export function mesurerAssises({ image: { data, w, h }, valide, px_par_m }) {
  const rang = Array.from({ length: h }, (_, y) => {
    const l = [];
    for (let x = 0; x < w; x++) { const i = y * w + x; if (valide[i]) l.push(data[3 * i] * .2126 + data[3 * i + 1] * .7152 + data[3 * i + 2] * .0722); }
    return l.length > Math.max(6, .08 * w) ? l.sort((a, b) => a - b)[l.length >> 1] : NaN;
  });
  const R = Math.round(.3 * px_par_m), f = rang.map((x, y) => {
    let s = 0, c = 0;
    for (let d = Math.max(0, y - R); d <= Math.min(h - 1, y + R); d++) if (rang[d] === rang[d]) { s += rang[d]; c++; }
    return x === x ? (x - s / c) / (s / c + 8) : NaN;
  });
  const vus = f.filter(x => x === x); if (!(Math.sqrt(vus.reduce((s, x) => s + x * x, 0) / (vus.length || 1)) >= .08)) return 0;
  const lien = lag => {
    let s = 0, a = 0, b = 0, c = 0;
    for (let y = 0; y + lag < h; y++) if (f[y] === f[y] && f[y + lag] === f[y + lag]) { s += f[y] * f[y + lag]; a += f[y] ** 2; b += f[y + lag] ** 2; c++; }
    return c > 24 ? s / Math.sqrt(a * b || 1) : -1;
  };
  // Le premier sommet franc, des planches aux rondins : un multiple d'un pas fin ne compte pas.
  for (let d = Math.max(4, Math.round(.08 * px_par_m)); d <= Math.round(.45 * px_par_m); d++) {
    const c = lien(d); if (c < .35 || c < lien(d - 1) || c < lien(d + 1)) continue;
    const deux = Math.max(...[-2, -1, 0, 1, 2].map(e => lien(2 * d + e)));
    return d >= .24 * px_par_m && deux >= .18 ? d / px_par_m : 0;
  }
  return 0;
}
