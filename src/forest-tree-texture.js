import * as THREE from 'three';

// Planche des rameaux de la forêt : quatre branches vues de dessus (épicéa, sapin, cèdre, pin),
// base en bas de la case et pointe en haut. Dessinée en JavaScript pur (aucun canevas) : le résultat
// est le même partout, y compris sous Node, et ses mipmaps conservent la couverture des aiguilles.
export const BOUGH_CELLS = { spruce: [0, 0], fir: [1, 0], cedar: [0, 1], pine: [1, 1] };
const SPECIES = {
  spruce: { needle: 11, angle: .75, twig: .30, step: 13, dark: [20, 43, 36], light: [70, 112, 87], width: 1.7 },
  fir: { needle: 12, angle: 1.0, twig: .34, step: 15, dark: [19, 46, 28], light: [73, 120, 67], width: 1.9 },
  cedar: { needle: 9, angle: .6, twig: .36, step: 11, dark: [24, 49, 32], light: [87, 126, 76], width: 2 },
  pine: { needle: 30, angle: .5, twig: .30, step: 34, dark: [27, 50, 27], light: [92, 129, 67], width: 1.5 }
};

function drawBough(data, size, ox, oy, cell, species, seed) {
  const look = SPECIES[species], k = cell / 512;
  let s = seed;
  const rand = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296);
  // Trait anticrénelé qui s'affine vers sa pointe.
  function stroke(x0, y0, x1, y1, width, r, g, b) {
    const pad = width + 1;
    const minX = Math.max(1, Math.floor(Math.min(x0, x1) - pad)), maxX = Math.min(cell - 2, Math.ceil(Math.max(x0, x1) + pad));
    const minY = Math.max(1, Math.floor(Math.min(y0, y1) - pad)), maxY = Math.min(cell - 2, Math.ceil(Math.max(y0, y1) + pad));
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const t = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / l2));
      const d = Math.hypot(x - x0 - dx * t, y - y0 - dy * t);
      const a = Math.min(1, Math.max(0, width * .5 * (1 - t * .5) + .5 - d));
      if (a <= 0) continue;
      const i = ((oy + y) * size + ox + x) * 4;
      data[i] += (r - data[i]) * a; data[i + 1] += (g - data[i + 1]) * a; data[i + 2] += (b - data[i + 2]) * a;
      data[i + 3] = Math.max(data[i + 3], a * 255);
    }
  }
  function twig(x, y, angle, length, level) {
    const bend = (rand() - .5) * (level ? .5 : .12), steps = Math.max(2, Math.round(length / (10 * k)));
    const points = [[x, y, angle]];
    for (let i = 1; i <= steps; i++) {
      const [px, py, pa] = points[i - 1], a = pa + bend / steps + (rand() - .5) * .07;
      points.push([px + Math.cos(a) * length / steps, py + Math.sin(a) * length / steps, a]);
    }
    const at = t => {
      const f = Math.min(steps - .001, t * steps), i = Math.floor(f), u = f - i, a = points[i], b = points[i + 1];
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2]];
    };
    if (level < 2) {
      const spacing = look.step * k * (level ? 1.15 : 1), count = Math.floor(length / spacing);
      for (let i = 0; i < count; i++) for (const side of [-1, 1]) {
        if (rand() < .1) continue;
        const t = Math.min(.97, (i + .2 + rand() * .7) / count), [px, py, pa] = at(t);
        // Contour en fer de lance : court à la base, ample au premier tiers, effilé au bout.
        const reach = level ? length * .38 * (1 - t * .65) : cell * look.twig * Math.min(1, .45 + t * 2.4) * Math.pow(1 - t, .62);
        twig(px, py, pa + side * (.95 - t * .3 + (rand() - .5) * .3), reach * (.62 + rand() * .55), level + 1);
      }
    }
    for (let i = 0; i < steps; i++) stroke(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1], (3 - level) * 1.2 * k, 46, 36, 27);
    const needles = Math.floor(length / (2.1 * k));
    for (let i = 0; i < needles; i++) for (const side of [-1, 1]) {
      const t = (i + rand()) / needles, [px, py, pa] = at(t);
      const a = pa + side * look.angle * (1 - t * .35) * (.75 + rand() * .5), l = look.needle * k * (.65 + rand() * .55) * (1 - t * .3);
      const fresh = Math.min(1, rand() * .6 + (level > 0 ? t * .5 : 0)), [d, c] = [look.dark, look.light];
      stroke(px, py, px + Math.cos(a) * l, py + Math.sin(a) * l, look.width * k,
        d[0] + (c[0] - d[0]) * fresh, d[1] + (c[1] - d[1]) * fresh, d[2] + (c[2] - d[2]) * fresh);
    }
  }
  twig(cell * .5, 3, Math.PI / 2, cell * .93, 0);
}

function mipmaps(base, size, threshold) {
  const levels = [{ data: base, width: size, height: size }];
  let target = 0;
  for (let i = 3; i < base.length; i += 4) if (base[i] >= threshold) target++;
  target /= size * size;
  for (let previous = base, w = size >> 1; w >= 1; w >>= 1) {
    const next = new Uint8Array(w * w * 4), p = w * 2;
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
      const i = (y * 2 * p + x * 2) * 4 + c;
      next[(y * w + x) * 4 + c] = (previous[i] + previous[i + 4] + previous[i + p * 4] + previous[i + p * 4 + 4]) / 4;
    }
    // L'alpha réduit s'affaiblit : il est remis à l'échelle pour que le feuillage garde sa densité au loin.
    let low = .5, high = 6;
    for (let step = 0; step < 10; step++) {
      const mid = (low + high) / 2; let n = 0;
      for (let i = 3; i < next.length; i += 4) if (next[i] * mid >= threshold) n++;
      if (n / (w * w) < target * .93) low = mid; else high = mid;
    }
    const scaled = next.slice();
    for (let i = 3; i < next.length; i += 4) scaled[i] = Math.min(255, next[i] * high);
    levels.push({ data: scaled, width: w, height: w });
    previous = next;
  }
  return levels;
}

let atlas = null;
// Une seule planche pour toute la forêt ; libérée du GPU avec les matériaux, elle y revient au besoin.
export function boughAtlas(size = 1024) {
  if (atlas) return atlas;
  const data = new Uint8ClampedArray(size * size * 4), cell = size / 2;
  for (let i = 0; i < data.length; i += 4) { data[i] = 20; data[i + 1] = 38; data[i + 2] = 28; }
  Object.entries(BOUGH_CELLS).forEach(([species, [cx, cy]], i) => drawBough(data, size, cx * cell, cy * cell, cell, species, 7001 + i * 977));
  const levels = mipmaps(new Uint8Array(data.buffer), size, .4 * 255);
  atlas = new THREE.DataTexture(levels[0].data, size, size, THREE.RGBAFormat);
  atlas.mipmaps = levels; atlas.generateMipmaps = false;
  atlas.magFilter = THREE.LinearFilter; atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8;
  atlas.name = 'forest-boughs'; atlas.needsUpdate = true;
  return atlas;
}
