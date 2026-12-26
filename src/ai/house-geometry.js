// Petites primitives de maillage (repère de la scène : y vers le haut). Module pur.
const round = value => Math.round(value * 1000) / 1000 || 0;
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const n = Math.hypot(...a) || 1; return a.map(v => v / n); };

// Contour extrudé vers l'arrière (-z) : face avant exactement sur le dessin.
export function prism(front, depth) {
  const n = front.length, back = front.map(p => [p[0], p[1], p[2] - depth]);
  const faces = [front.map((_, i) => i), back.map((_, i) => n + i).reverse()];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([j, i, n + i, n + j]); }
  return { verts: [...front, ...back].map(p => p.map(round)), faces };
}

// Barre rectangulaire d'un point à un autre.
export function beam(from, to, size = .1) {
  const way = unit(sub(to, from)), side = unit(cross(way, Math.abs(way[2]) > .9 ? [0, 1, 0] : [0, 0, 1])), other = cross(way, side), h = size / 2;
  const ring = p => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => add(add(p, side, a * h), other, b * h));
  const verts = [...ring(from), ...ring(to)].map(p => p.map(round));
  return { verts, faces: [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]] };
}

// Intervalles d'une verticale x à l'intérieur d'un polygone [x, y] : pour les lames de bardage.
export function verticalSpans(polygon, x) {
  const cuts = [];
  for (let i = 0; i < polygon.length; i++) {
    const [ax, ay] = polygon[i], [bx, by] = polygon[(i + 1) % polygon.length];
    if ((ax <= x && bx > x) || (bx <= x && ax > x)) cuts.push(ay + (by - ay) * (x - ax) / (bx - ax));
  }
  cuts.sort((a, b) => a - b);
  return Array.from({ length: cuts.length >> 1 }, (_, i) => [cuts[2 * i], cuts[2 * i + 1]]);
}

export const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
