// Aimant de tracé : cale les points du modèle sur les vrais bords de la photo et mesure, segment par
// segment, la part qui suit réellement un bord. Module pur : image en niveaux de gris { data, width, height }.
// Points en 0..1000.

// Force du bord en travers d'un segment (gradient projeté sur sa normale).
function strength(image, x, y, nx, ny) {
  const { data, width, height } = image;
  const at = (u, v) => data[Math.min(height - 1, Math.max(0, Math.round(v))) * width + Math.min(width - 1, Math.max(0, Math.round(u)))];
  return Math.abs(at(x + nx * 2, y + ny * 2) - at(x - nx * 2, y - ny * 2));
}

// Seuil au-delà duquel un pixel compte comme « bord » : le quart le plus contrasté de la photo.
export function edgeThreshold(image) {
  const { data, width, height } = image, found = [];
  for (let y = 3; y < height - 3; y += 7) for (let x = 3; x < width - 3; x += 7) {
    const i = y * width + x;
    found.push(Math.max(Math.abs(data[i + 2] - data[i - 2]), Math.abs(data[i + 2 * width] - data[i - 2 * width])));
  }
  found.sort((a, b) => a - b);
  return Math.max(12, found[Math.floor(found.length * .75)] ?? 12);
}

// Part du segment posée sur un bord (tolérance ±2 px), et force moyenne.
export function segmentScore(image, a, b, threshold = edgeThreshold(image), slack = [-2, -1, 0, 1, 2]) {
  const [ax, ay, bx, by] = [a[0] * image.width / 1000, a[1] * image.height / 1000, b[0] * image.width / 1000, b[1] * image.height / 1000];
  const length = Math.hypot(bx - ax, by - ay);
  if (length < 6) return { on: 1, mean: 0 };
  const nx = -(by - ay) / length, ny = (bx - ax) / length, steps = Math.min(80, Math.ceil(length / 3));
  let on = 0, mean = 0;
  for (let i = 1; i < steps; i++) {
    const t = i / steps, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
    const best = Math.max(...slack.map(k => strength(image, x + nx * k, y + ny * k, nx, ny)));
    on += best >= threshold ? 1 : 0;
    mean += Math.min(best, threshold * 3);
  }
  return { on: on / (steps - 1), mean: mean / (steps - 1) };
}

// Déplace chaque point (au plus « radius ») là où ses segments voisins suivent le mieux les bords.
export function snapPath(image, points, { closed = true, radius = 14, threshold = edgeThreshold(image) } = {}) {
  const out = points.map(p => [p[0], p[1]]), n = out.length;
  const neighbours = i => [closed || i > 0 ? out[(i - 1 + n) % n] : null, closed || i < n - 1 ? out[(i + 1) % n] : null].filter(Boolean);
  let slack = [-2, -1, 0, 1, 2];
  const value = (i, p) => neighbours(i).reduce((sum, other) => { const s = segmentScore(image, p, other, threshold, slack); return sum + s.mean * (.3 + s.on); }, 0);
  for (const [step, loose] of [[4, true], [2, true], [1, false], [1, false]]) for (let i = 0; i < n; i++) {
    slack = loose ? [-2, -1, 0, 1, 2] : [0];
    const origin = points[i], reach = step === 4 ? radius : step === 2 ? 6 : 4;
    let best = out[i], score = value(i, out[i]) * (loose ? 1.05 : 1.01);
    for (let dx = -reach; dx <= reach; dx += step) for (let dy = -reach; dy <= reach; dy += step) {
      const p = [out[i][0] + dx, out[i][1] + dy];
      const away = Math.hypot(p[0] - origin[0], p[1] - origin[1]);
      if (away > radius || p[0] < 0 || p[0] > 1000 || p[1] < 0 || p[1] > 1000) continue;
      const found = value(i, p) * (1 - .25 * away / radius);
      if (found > score) { score = found; best = p; }
    }
    out[i] = [Math.round(best[0]), Math.round(best[1])];
  }
  return out;
}
