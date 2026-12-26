// Baguette : on encadre un élément, son contour est trouvé par la couleur. Aucun modèle. Module pur.

// Bouche les petits trous et les fentes (meneaux, barreaux) : dilatation puis érosion.
function close(mask, width, height, radius) {
  const pass = (input, keep) => {
    let current = input;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const out = new Uint8Array(width * height);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        let value = keep;
        for (let k = -radius; k <= radius; k++) {
          const nx = x + k * dx, ny = y + k * dy;
          if (nx >= 0 && ny >= 0 && nx < width && ny < height && current[ny * width + nx] !== keep) { value = 1 - keep; break; }
        }
        out[y * width + x] = value;
      }
      current = out;
    }
    return current;
  };
  return pass(pass(mask, 0), 1);
}

// Contour extérieur (voisinage de Moore), puis simplification de Douglas-Peucker.
function trace(mask, width, height) {
  const on = (x, y) => x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x] === 1;
  const first = mask.indexOf(1);
  if (first < 0) return [];
  const around = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const start = [first % width, Math.floor(first / width)], path = [start];
  let [x, y] = start, from = 6;
  for (let guard = 0; guard < width * height * 4; guard++) {
    let found = false;
    for (let k = 0; k < 8; k++) {
      const d = (from + k) % 8, [dx, dy] = around[d];
      if (!on(x + dx, y + dy)) continue;
      x += dx; y += dy; from = (d + 6) % 8; found = true;
      break;
    }
    if (!found || (x === start[0] && y === start[1])) break;
    path.push([x, y]);
  }
  return path;
}

function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0], [bx, by] = points.at(-1), length = Math.hypot(bx - ax, by - ay) || 1;
  let worst = 0, index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = Math.abs((bx - ax) * (ay - points[i][1]) - (ax - points[i][0]) * (by - ay)) / length;
    if (d > worst) { worst = d; index = i; }
  }
  return worst <= tolerance ? [points[0], points.at(-1)] : [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}

// Lissage 3×3 : le grain du bardage ou de la neige n'arrête plus le remplissage.
function soften({ data, width, height }) {
  const out = new Uint8Array(data.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) {
    let sum = 0, count = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < width && ny < height) { sum += data[(ny * width + nx) * 3 + c]; count++; }
    }
    out[(y * width + x) * 3 + c] = sum / count;
  }
  return { data: out, width, height };
}

// Détourage par cadre (le principe de GrabCut) : les couleurs autour du cadre disent ce qu'est le fond,
// celles du centre ce qu'est l'objet ; on reclasse trois fois, puis on garde le plus grand morceau.
export function cut(source, [u0, v0, u1, v1]) {
  const image = soften(source), { width, height, data } = image;
  const px = u => Math.min(width - 1, Math.max(0, Math.round(u / 1000 * width))), py = v => Math.min(height - 1, Math.max(0, Math.round(v / 1000 * height)));
  const x0 = px(Math.min(u0, u1)), x1 = px(Math.max(u0, u1)), y0 = py(Math.min(v0, v1)), y1 = py(Math.max(v0, v1));
  if (x1 - x0 < 6 || y1 - y0 < 6) return null;
  const bin = i => (data[i * 3] >> 5) * 64 + (data[i * 3 + 1] >> 5) * 8 + (data[i * 3 + 2] >> 5);
  const margin = Math.max(6, Math.round(Math.max(x1 - x0, y1 - y0) * .12));
  const front = new Float32Array(512), back = new Float32Array(512);
  for (let y = Math.max(0, y0 - margin); y <= Math.min(height - 1, y1 + margin); y++) for (let x = Math.max(0, x0 - margin); x <= Math.min(width - 1, x1 + margin); x++) {
    const i = y * width + x;
    if (x < x0 || x > x1 || y < y0 || y > y1) back[bin(i)]++;
    else if (Math.abs(x - (x0 + x1) / 2) < (x1 - x0) * .28 && Math.abs(y - (y0 + y1) / 2) < (y1 - y0) * .28) front[bin(i)]++;
  }
  let mask = new Uint8Array(width * height);
  for (let round = 0; round < 3; round++) {
    const sum = table => table.reduce((total, value) => total + value, 0) || 1, f = sum(front), b = sum(back);
    mask = new Uint8Array(width * height);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * width + x, k = bin(i); mask[i] = front[k] / f > back[k] / b * .9 ? 1 : 0; }
    front.fill(0);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * width + x; if (mask[i]) front[bin(i)]++; else back[bin(i)] += .3; }
  }
  return outlineOf(largestPart(close(mask, width, height, Math.max(2, Math.round(width / 200))), width, height), width, height);
}

function largestPart(mask, width, height) {
  const seen = new Uint8Array(mask.length);
  let best = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const part = [start];
    seen[start] = 1;
    for (let n = 0; n < part.length; n++) {
      const at = part[n], x = at % width;
      for (const next of [x + 1 < width ? at + 1 : -1, x ? at - 1 : -1, at + width, at - width]) if (next >= 0 && next < mask.length && mask[next] && !seen[next]) { seen[next] = 1; part.push(next); }
    }
    if (part.length > best.length) best = part;
  }
  const out = new Uint8Array(mask.length);
  for (const at of best) out[at] = 1;
  return out;
}

function outlineOf(mask, width, height) {
  const path = trace(mask, width, height);
  if (path.length < 8) return null;
  const half = Math.floor(path.length / 2);
  const rough = [...simplify(path.slice(0, half + 1), width / 160).slice(0, -1), ...simplify([...path.slice(half), path[0]], width / 160).slice(0, -1)];
  const polygon = rough.slice(0, 60).map(([x, y]) => [Math.round(x / width * 1000), Math.round(y / height * 1000)]);
  const xs = polygon.map(p => p[0]), ys = polygon.map(p => p[1]);
  return { polygon, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}
