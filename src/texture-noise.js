// Bruits communs aux matières procédurales. Module pur : ni DOM ni three.js, les mêmes valeurs dans
// l'application, les workers, l'éditeur, les exports et les tests.

export function hash2(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// Bruit de valeur périodique (période en cellules) pour des textures sans couture.
export function tileNoise(x, y, period, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf*xf*(3-2*xf), v = yf*yf*(3-2*yf);
  const px = period[0], py = period[1];
  const x0 = ((xi % px) + px) % px, y0 = ((yi % py) + py) % py;
  const x1 = (x0 + 1) % px, y1 = (y0 + 1) % py;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return a + (b-a)*u + (c-a)*v + (a-b-c+d)*u*v;
}

export function fbm(x, y, period, octaves = 5, seed = 0) {
  let sum = 0, amp = .5, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tileNoise(x*f, y*f, [period[0]*f, period[1]*f], seed + o*17);
    norm += amp; amp *= .5; f *= 2;
  }
  return sum / norm;
}

// Cellules de Voronoï périodiques : distance au bord (f2-f1) et identifiant de cellule.
export function voronoi(x, y, period, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j;
    const wx = ((cx % period[0]) + period[0]) % period[0], wy = ((cy % period[1]) + period[1]) % period[1];
    const px = cx + .15 + .7*hash2(wx, wy, seed), py = cy + .15 + .7*hash2(wx, wy, seed + 9);
    const d = Math.hypot(px - x, py - y);
    if (d < f1) { f2 = f1; f1 = d; id = hash2(wx, wy, seed + 3); }
    else if (d < f2) f2 = d;
  }
  return { edge: f2 - f1, id };
}

export const mix = (a, b, t) => a + (b - a)*t;
export const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x-a)/(b-a))); return t*t*(3-2*t); };

// Réunit plusieurs familles de générateurs : deux matières de même nom s'écraseraient sans erreur.
export function registry(...families) {
  const all = {};
  for (const family of families) for (const [name, generator] of Object.entries(family)) {
    if (name in all) throw new Error(`Matière définie deux fois : ${name}`);
    all[name] = generator;
  }
  return all;
}
