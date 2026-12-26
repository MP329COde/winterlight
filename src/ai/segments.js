// Segments droits réellement présents dans la photo : pixels de même orientation de gradient, regroupés de
// proche en proche, puis ajustés par une droite. Aucun modèle, aucune bibliothèque. Module pur.
export function detectSegments({ data, width, height }, { box = [0, 0, width, height], minLength = width * .03, tolerance = 14, strength = 40 } = {}) {
  const size = width * height, angle = new Float32Array(size), power = new Float32Array(size);
  const [x0, y0, x1, y1] = box.map(Math.round);
  for (let y = Math.max(1, y0); y < Math.min(height - 1, y1); y++) for (let x = Math.max(1, x0); x < Math.min(width - 1, x1); x++) {
    const i = y * width + x, at = (dx, dy) => data[i + dy * width + dx];
    const gx = at(1, -1) + 2 * at(1, 0) + at(1, 1) - at(-1, -1) - 2 * at(-1, 0) - at(-1, 1);
    const gy = at(-1, 1) + 2 * at(0, 1) + at(1, 1) - at(-1, -1) - 2 * at(0, -1) - at(1, -1);
    power[i] = Math.hypot(gx, gy); angle[i] = Math.atan2(gy, gx);
  }
  const used = new Uint8Array(size), limit = tolerance * Math.PI / 180, found = [];
  const seeds = [...power.keys()].filter(i => power[i] >= strength).sort((a, b) => power[b] - power[a]);
  for (const seed of seeds) {
    if (used[seed]) continue;
    const region = [seed];
    let sin = Math.sin(angle[seed]), cos = Math.cos(angle[seed]);
    used[seed] = 1;
    for (let k = 0; k < region.length; k++) {
      const x = region[k] % width, y = (region[k] - x) / width, mean = Math.atan2(sin, cos);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const j = (y + dy) * width + x + dx;
        if (j < 0 || j >= size || used[j] || power[j] < strength) continue;
        const gap = Math.abs(Math.atan2(Math.sin(angle[j] - mean), Math.cos(angle[j] - mean)));
        if (gap > limit) continue;
        used[j] = 1; region.push(j); sin += Math.sin(angle[j]); cos += Math.cos(angle[j]);
      }
    }
    if (region.length < minLength) continue;
    // Droite ajustée : axe principal du nuage de pixels.
    const xs = region.map(i => i % width), ys = region.map(i => Math.floor(i / width));
    const mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length;
    let xx = 0, yy = 0, xy = 0;
    for (let k = 0; k < xs.length; k++) { xx += (xs[k] - mx) ** 2; yy += (ys[k] - my) ** 2; xy += (xs[k] - mx) * (ys[k] - my); }
    const theta = .5 * Math.atan2(2 * xy, xx - yy), dx = Math.cos(theta), dy = Math.sin(theta);
    const along = xs.map((x, k) => (x - mx) * dx + (ys[k] - my) * dy), across = xs.map((x, k) => Math.abs((x - mx) * -dy + (ys[k] - my) * dx));
    const from = Math.min(...along), to = Math.max(...along);
    if (to - from < minLength || across.reduce((s, v) => s + v, 0) / across.length > 1.6) continue;
    found.push([[mx + dx * from, my + dy * from], [mx + dx * to, my + dy * to]]);
  }
  return found;
}
