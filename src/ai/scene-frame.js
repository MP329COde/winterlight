// Repère du bâtiment d'après la perspective : deux plans verticaux, orientés vers leurs points de fuite, qui
// se rejoignent à un angle. Tout point de la photo se pose sur l'un d'eux sans changer de place à l'écran.
import { cameraFrom, makeDrawingView, onGround, onPlane } from './drawing.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Polygone coupé à la verticale x = cut : on garde un côté.
export function clip(polygon, cut, keepLeft) {
  const inside = p => keepLeft ? p[0] <= cut : p[0] >= cut, out = [];
  polygon.forEach((p, i) => {
    const q = polygon[(i + 1) % polygon.length];
    if (inside(p)) out.push(p);
    if (inside(p) !== inside(q)) out.push([cut, p[1] + (q[1] - p[1]) * (cut - p[0]) / (q[0] - p[0])]);
  });
  return out;
}

// L'angle du bâtiment : de part et d'autre, chaque face suit sa propre famille d'arêtes.
export function findCorner(families, left, right) {
  const weight = (family, cut, before) => families[family].inliers.reduce((sum, [a, b]) =>
    sum + (((a[0] + b[0]) / 2 < cut) === before ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0), 0);
  let best = { score: -1 };
  for (let cut = left; cut <= right; cut += 5) for (const [a, b] of [[0, 1], [1, 0]]) {
    const score = weight(a, cut, true) + weight(b, cut, false);
    if (score > best.score) best = { score, cut, sides: [a, b] };
  }
  return best;
}

// vanishing : les deux points de fuite en 0..1000 ; base : y du pied du bâtiment à l'angle.
export function makeFrame({ horizon, fov, vanishing, cut, sides, base }, aspect) {
  const camera = { horizon, fov, camera_height: 1.8 }, view = makeDrawingView(camera, aspect), eye = view.eye;
  const way = (u, v) => onPlane(view, u / 1000, v / 1000, -10).map((c, i) => c - eye[i]);
  const distance = clamp(-onGround(view, cut / 1000, base / 1000, 0, 14)[2], 8, 40);
  const corner = onPlane(view, cut / 1000, base / 1000, -distance);
  const faces = sides.map(family => {
    const [u, v] = vanishing[family], d = way(u, v), size = Math.hypot(d[0], d[2]) || 1;
    // La direction va toujours vers la droite de l'image.
    const sign = d[0] < 0 ? -1 : 1, along = [sign * d[0] / size, 0, sign * d[2] / size];
    return { along, normal: [-along[2], 0, along[0]] };
  });
  // pull : part du trajet vers l'œil (profondeur sans déplacement à l'écran).
  const place = (u, v, side, pull = 0) => {
    const { normal } = faces[side], ray = way(u, v), dot = normal.reduce((s, n, i) => s + n * ray[i], 0);
    let t = Math.abs(dot) > 1e-5 ? normal.reduce((s, n, i) => s + n * (corner[i] - eye[i]), 0) / dot : -1;
    if (!(t > 0) || t * Math.abs(ray[2]) > distance * 3) t = distance / Math.abs(ray[2]);
    return eye.map((e, i) => e + ray[i] * t * (1 - pull));
  };
  // Profondeur lue au sol : ce qui touche la neige en (u, v) est devant le mur de cette part du trajet.
  const reach = (u, v, side) => {
    const ray = way(u, v), wall = place(u, v, side), full = Math.hypot(...wall.map((w, i) => w - eye[i]));
    if (ray[1] >= -1e-5) return 0;
    const ground = -eye[1] / ray[1] * Math.hypot(...ray);
    return clamp(1 - ground / full, 0, .4);
  };
  return { camera: cameraFrom(camera), view, eye, cut, faces, place, reach, distance, sideOf: u => u < cut ? 0 : 1 };
}
